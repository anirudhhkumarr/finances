import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Delete } from 'lucide-react';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '-', '0', 'backspace'];

const NumberPad = ({ label, value, isAmount, onChange, onCommit, onCancel, sheetRef }) => {
    const appendDigit = (digit) => {
        if (value === '0') {
            onChange(digit);
            return;
        }
        if (value === '-0') {
            onChange(`-${digit}`);
            return;
        }
        onChange(`${value}${digit}`);
    };

    const toggleSign = () => {
        onChange(value.startsWith('-') ? value.slice(1) : `-${value}`);
    };

    const deleteLast = () => {
        onChange(value.slice(0, -1));
    };

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key >= '0' && e.key <= '9') {
                e.preventDefault();
                if (value === '0') onChange(e.key);
                else if (value === '-0') onChange(`-${e.key}`);
                else onChange(`${value}${e.key}`);
            } else if (e.key === '-') {
                e.preventDefault();
                onChange(value.startsWith('-') ? value.slice(1) : `-${value}`);
            } else if (e.key === 'Backspace') {
                e.preventDefault();
                onChange(value.slice(0, -1));
            } else if (e.key === 'Enter') {
                e.preventDefault();
                onCommit();
            } else if (e.key === 'Escape') {
                e.preventDefault();
                onCancel();
            }
        };

        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [value, onChange, onCommit, onCancel]);

    const handleKeyPress = (key) => {
        if (key === '-') toggleSign();
        else if (key === 'backspace') deleteLast();
        else appendDigit(key);
    };

    const isNegativeRefund = isAmount && value.startsWith('-') && value.length > 1;
    const isNegative = value.startsWith('-');

    return createPortal(
        <div
            className="number-pad-backdrop"
            onClick={onCommit}
            role="presentation"
        >
            <div
                ref={sheetRef}
                className="number-pad-sheet"
                role="dialog"
                aria-modal="true"
                aria-label={label || 'Number pad'}
                onClick={(e) => e.stopPropagation()}
            >
                <div className="number-pad-header">
                    <div className="number-pad-meta">
                        <span className="number-pad-label">{label}</span>
                        <span className={`number-pad-preview ${isNegativeRefund ? 'negative-refund' : ''}`}>
                            {value || '0'}
                        </span>
                    </div>
                    <div className="number-pad-actions">
                        <button
                            type="button"
                            className="number-pad-clear"
                            onClick={() => onChange('')}
                            aria-label="Clear value"
                        >
                            C
                        </button>
                        <button
                            type="button"
                            className="number-pad-done"
                            onClick={onCommit}
                        >
                            Done
                        </button>
                    </div>
                </div>

                <div className="number-pad-grid">
                    {KEYS.map((key) => {
                        if (key === '-') {
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    className={`number-pad-key number-pad-key-sign ${isNegative ? 'active' : ''}`}
                                    onClick={() => handleKeyPress(key)}
                                    aria-label="Toggle negative sign"
                                    aria-pressed={isNegative}
                                >
                                    −
                                </button>
                            );
                        }
                        if (key === 'backspace') {
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    className="number-pad-key number-pad-key-action"
                                    onClick={() => handleKeyPress(key)}
                                    aria-label="Backspace"
                                >
                                    <Delete size={22} strokeWidth={1.75} />
                                </button>
                            );
                        }
                        return (
                            <button
                                key={key}
                                type="button"
                                className="number-pad-key"
                                onClick={() => handleKeyPress(key)}
                            >
                                {key}
                            </button>
                        );
                    })}
                </div>
            </div>
        </div>,
        document.body
    );
};

export default NumberPad;
