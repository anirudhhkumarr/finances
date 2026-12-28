import React, { useState, useEffect } from 'react';
import { fillDataGaps, generateMonthRecord } from '../utils/dataGapFiller';
import { CategoryMap } from '../utils/categoryConfig';
import { encryptBackup, decryptBackup } from '../utils/crypto';
import {
    getBackupFileHandle,
    clearBackupFileHandle,
    saveBackupFile,
    supportsFileSystemAccess,
    supportsFileShare
} from '../utils/backupStorage';
import { FinanceContext } from './context';

const DATA_KEY = 'financeAppData';

const defaultData = {
    records: [],
    transactions: [], // { id, date, category, amount, desc }
    balanceOverrides: {} // Map 'YYYY-MM' -> Amount
};

export const FinanceProvider = ({ children }) => {
    const [appData, setAppData] = useState(() => {
        const stored = localStorage.getItem(DATA_KEY);
        // Ensure balanceOverrides exists
        let data = stored ? JSON.parse(stored) : defaultData;

        // Auto-Fill Gaps on Load (User Requested)
        // Ensures full timeline from Jan 2020 -> Present exists immediately
        if (data.records) {
            data.records = fillDataGaps(data.records, data.transactions || []);
        }

        if (!data.balanceOverrides) data.balanceOverrides = {};
        return data;
    });

    // Save on change
    useEffect(() => {
        localStorage.setItem(DATA_KEY, JSON.stringify(appData));
    }, [appData]);

    // Password Modal State
    const [passwordRequest, setPasswordRequest] = useState(null); // { mode: 'export'|'import', onConfirm: (pass) => void, onCancel: () => void }
    const [linkedBackupFileName, setLinkedBackupFileName] = useState(null);
    const [backupToast, setBackupToast] = useState(null);

    // Load previously linked desktop backup file handle (if any)
    useEffect(() => {
        if (!supportsFileSystemAccess()) return;
        let active = true;
        getBackupFileHandle().then((handle) => {
            if (active && handle?.name) {
                setLinkedBackupFileName(handle.name);
            }
        });
        return () => { active = false; };
    }, []);

    // Auto-dismiss toast notifications
    useEffect(() => {
        if (!backupToast) return;
        const timer = setTimeout(() => setBackupToast(null), 2800);
        return () => clearTimeout(timer);
    }, [backupToast]);

    const resetBackupFile = async () => {
        await clearBackupFileHandle();
        setLinkedBackupFileName(null);
    };

    const getExportConfirmLabel = () => {
        if (supportsFileSystemAccess()) {
            return linkedBackupFileName ? 'Save' : 'Choose File';
        }
        if (supportsFileShare()) return 'Share / Save';
        return 'Download';
    };

    // Export Data (Encrypted Backup via File System Access API, Web Share API, or download fallback)
    const exportData = () => {
        setPasswordRequest({
            mode: 'export',
            onConfirm: async (password) => {
                try {
                    let payload;
                    if (!password) {
                        payload = JSON.stringify(appData, null, 2);
                    } else {
                        const encrypted = await encryptBackup(appData, password);
                        payload = JSON.stringify(encrypted);
                    }

                    setPasswordRequest(null);
                    const result = await saveBackupFile(payload, 'finance_backup.json');
                    if (result.canceled) return;

                    if (result.method === 'fs-overwrite' || result.method === 'fs-pick') {
                        setLinkedBackupFileName(result.fileName);
                        setBackupToast(`Saved to ${result.fileName}`);
                    } else if (result.method === 'share') {
                        setBackupToast('Backup ready to save');
                    }
                } catch (e) {
                    setPasswordRequest(null);
                    alert("Export Failed: " + e.message);
                }
            },
            onCancel: () => setPasswordRequest(null)
        });
    };

    // Import Data (Restore)
    const importData = (file) => {
        const reader = new FileReader();
        reader.onload = async (e) => {
            try {
                const json = JSON.parse(e.target.result);

                // Detect Encrypted Format
                if (json.v === 1 && json.salt && json.iv && json.data) {
                    // Trigger Password Modal
                    setPasswordRequest({
                        mode: 'import',
                        onConfirm: async (password) => {
                            setPasswordRequest(null);
                            if (!password) return; // Cannot decrypt without password
                            try {
                                const restoredData = await decryptBackup(json, password);
                                if (restoredData && restoredData.records) {
                                    setAppData(restoredData);
                                    alert("Data Restored Successfully!");
                                } else {
                                    alert("Invalid Backup Structure");
                                }
                            } catch {
                                alert("Failed: Incorrect Password or File Corrupt");
                            }
                        },
                        onCancel: () => setPasswordRequest(null)
                    });
                } else {
                    // Plain JSON
                    if (json.records && Array.isArray(json.records)) {
                        setAppData(json);
                        alert("Data Restored Successfully!");
                    } else {
                        alert("Invalid Backup File");
                    }
                }
            } catch (err) {
                console.error("Import Failed", err);
                alert("Failed to parse backup file");
            }
        };
        reader.readAsText(file);
    };

    const saveTransaction = (dateStr, id, field, val, overrides = {}) => {
        let value = val;
        if (field === 'amount') value = parseFloat(val);

        setAppData(prev => {
            let nextTxns = [...(prev.transactions || [])];

            if (!id) {
                // Create
                if (!value && value !== 0 && value !== '') return prev;
                if (field === 'category' && value === '') return prev;

                const newTxn = {
                    id: Date.now().toString(),
                    date: dateStr,
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Los_Angeles',
                    category: overrides.category || '',
                    amount: 0
                };
                newTxn[field] = value;
                nextTxns.push(newTxn);
            } else {
                // Update
                const idx = nextTxns.findIndex(t => t.id === id);
                if (idx !== -1) {
                    const txn = { ...nextTxns[idx], [field]: value };
                    // Delete if empty
                    if (!txn.category && !txn.amount && txn.amount !== 0) {
                        nextTxns.splice(idx, 1);
                    } else {
                        nextTxns[idx] = txn;
                    }
                }
            }

            const newData = { ...prev, transactions: nextTxns };

            // Sync logic (simplified syncMonth)
            const monthId = dateStr.slice(0, 7);
            const syncedData = syncMonth(newData, monthId);
            return syncedData;
        });
    };

    // CategoryMap imported from utils/categoryConfig


    const updateRecordValue = (recordId, group, field, value, formula) => {
        setAppData(prev => {
            const nextRecords = [...(prev.records || [])];
            let recordIdx = nextRecords.findIndex(r => r.id === recordId);

            let record;
            if (recordIdx === -1) {
                // Determine Year for structure? Standard structure.
                record = {
                    id: recordId,
                    income: { gross: 0, net: 0, other: 0 },
                    expenses: { rent: 0, car: 0, chase: 0, amex: 0, discover: 0, usbank: 0, other: 0 },
                    savings: { tax: 0, '401k': 0, stock: 0 }
                };
                nextRecords.push(record);
                recordIdx = nextRecords.length - 1;
            } else {
                record = { ...nextRecords[recordIdx] };
            }

            if (!record[group]) record[group] = {};

            if (!record[group]) record[group] = {};

            // Value Logic
            if (value === '' || value === null) {
                // Clear: Revert to System Calculation (Copy + Transactions)
                const [y, m] = recordId.split('-').map(Number);
                let prevY = y;
                let prevM = m - 1;
                if (prevM === 0) { prevM = 12; prevY -= 1; }
                const prevId = `${prevY}-${String(prevM).padStart(2, '0')}`;
                const prevRecord = nextRecords.find(r => r.id === prevId);

                // Generate system prediction
                // Helper imported from dataGapFiller
                const systemRecord = generateMonthRecord(recordId, prevRecord, prev.transactions);

                // Restore only this field
                const systemValue = systemRecord[group]?.[field] || 0;
                const systemExpr = systemRecord[group]?.[field + '_expr'];

                record[group][field] = systemValue;
                if (systemExpr) record[group][field + '_expr'] = systemExpr;
                else delete record[group][field + '_expr'];
            } else {
                // Explicit Value: Set Manual Override
                record[group][field] = parseFloat(value) || 0;

                // Mark as Manual so it sticks
                record._isAutoFilled = false;

                // Handle Formula
                if (formula) {
                    record[group][field + '_expr'] = formula;
                } else {
                    delete record[group][field + '_expr'];
                }
            }

            // Recalc Derived Tax
            // Tax = (Gross + Other) - 401k - Net
            if (group === 'income' || group === 'savings') {
                // Ensure we have copies of groups we access/mutate
                record.income = { ...(record.income || {}) };
                record.savings = { ...(record.savings || {}) };

                const gross = parseFloat(record.income.gross) || 0;
                const net = parseFloat(record.income.net) || 0;
                const other = parseFloat(record.income.other) || 0;
                const k401 = parseFloat(record.savings['401k']) || 0;

                // Derived Tax: (Gross + Other) - 401k - Net
                const derivedTax = (gross + other) - k401 - net;

                record.income.tax = derivedTax;
            }

            nextRecords[recordIdx] = record;
            return { ...prev, records: nextRecords };
        });
    };

    const syncMonth = (data, monthId) => {
        let nextRecords = [...(data.records || [])];
        const recordIdx = nextRecords.findIndex(r => r.id === monthId);

        // Find Previous Record for "Copy" Context
        const [y, m] = monthId.split('-').map(Number);
        let prevY = y;
        let prevM = m - 1;
        if (prevM === 0) { prevM = 12; prevY -= 1; }
        const prevId = `${prevY}-${String(prevM).padStart(2, '0')}`;
        const prevRecord = nextRecords.find(r => r.id === prevId);

        // Regenerate the record using system logic (preferring current values over previous)
        const currentRecord = recordIdx !== -1 ? nextRecords[recordIdx] : null;
        const newRecord = generateMonthRecord(monthId, prevRecord, data.transactions || [], currentRecord);

        if (recordIdx === -1) {
            nextRecords.push(newRecord);
        } else {
            nextRecords[recordIdx] = newRecord;
        }

        return { ...data, records: nextRecords };
    };

    const setBalanceOverride = (monthId, value) => {
        // Value might be string via input
        const numVal = value === '' ? NaN : parseFloat(value);

        setAppData(prev => {
            const overrides = { ...(prev.balanceOverrides || {}) };

            if (isNaN(numVal)) {
                delete overrides[monthId];
            } else {
                overrides[monthId] = numVal;
            }

            return { ...prev, balanceOverrides: overrides };
        });
    };

    return (
        <FinanceContext.Provider value={{
            appData,
            saveTransaction,
            updateRecordValue,
            CategoryMap,
            setBalanceOverride,
            exportData,
            importData,
            passwordRequest, // State for Modal
            setPasswordRequest,
            linkedBackupFileName,
            resetBackupFile,
            exportConfirmLabel: getExportConfirmLabel(),
            backupToast,
            syncRecord: (monthId) => setAppData(prev => syncMonth(prev, monthId)) // Wrapper to trigger state update
        }}>
            {children}
        </FinanceContext.Provider>
    );
};

