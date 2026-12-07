let balance = 0;

function validateAmount(amount: number): void {
    if (!Number.isSafeInteger(amount) || amount < 0) {
        throw new RangeError("Coin amount must be a non-negative safe integer");
    }
}

export function getCoins(): number {
    return balance;
}

/** Updates memory only. For persistent changes, use saveDataManager.ts or call saveRewards() afterward. */
export function addCoins(amount: number): void {
    validateAmount(amount);
    setCoins(balance + amount);
}

/** Updates memory only. Use spendCoins() in saveDataManager.ts to persist successful spending. */
export function consumeCoins(amount: number): boolean {
    validateAmount(amount);
    if (amount > balance) return false;

    balance -= amount;
    return true;
}

/** Restores the in-memory balance. Persistence is handled by saveDataManager.ts. */
export function setCoins(amount: number): void {
    validateAmount(amount);
    balance = amount;
}
