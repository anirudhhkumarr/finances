import React, { useState } from 'react';

const PasswordDialog = ({ mode, onConfirm, onCancel, linkedFileName, onChangeFile }) => {
    const [password, setPassword] = useState("");
    const [isProcessing, setIsProcessing] = useState(false);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget);
        const submittedPassword = String(formData.get('password') ?? password);
        setIsProcessing(true);
        // Wait for async confirm (encryption/decryption)
        await onConfirm(submittedPassword);
        setIsProcessing(false);
    };

    const submitText = isProcessing
        ? 'Processing...'
        : (mode === 'export' ? 'Save' : 'Unlock');

    return (
        <div className="pwd-dialog-overlay" onClick={!isProcessing ? onCancel : undefined}>
            <div className="pwd-dialog-content" onClick={e => e.stopPropagation()}>
                <h3 className="pwd-title">
                    {mode === 'export' ? 'Encrypt Backup' : 'Unlock Backup'}
                </h3>
                <p className="pwd-desc">
                    {mode === 'export'
                        ? 'Set a password to encrypt this file. Leave empty for no encryption.'
                        : 'This file is encrypted. Please enter the password.'}
                </p>

                {mode === 'export' && linkedFileName && (
                    <div className="pwd-linked-file">
                        <span>Target: <strong>{linkedFileName}</strong></span>
                        <button
                            type="button"
                            className="pwd-link-btn"
                            onClick={onChangeFile}
                            disabled={isProcessing}
                        >
                            Change
                        </button>
                    </div>
                )}

                <form onSubmit={handleSubmit} autoComplete="on">
                    <input
                        id="backup-password"
                        name="password"
                        type="password"
                        autoComplete="current-password"
                        className="pwd-input"
                        placeholder={mode === 'export' ? "Password (Optional)" : "Enter Password"}
                        value={password}
                        onChange={e => setPassword(e.target.value)}
                        autoFocus
                        disabled={isProcessing}
                    />

                    <div className="pwd-actions">
                        <button
                            type="button"
                            className="pwd-btn cancel"
                            onClick={onCancel}
                            disabled={isProcessing}
                        >
                            Cancel
                        </button>
                        <button
                            type="submit"
                            className="pwd-btn confirm"
                            disabled={isProcessing}
                        >
                            {submitText}
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
};

export default PasswordDialog;
