export class Cooldown {
    private readonly milliseconds: number;
    private readonly startTimes = new Map<string, number>();

    constructor(seconds: number) {
        if (!(seconds >= 0)) {
            throw new Error(
                `The chat cooldown (AI_COOLDOWN_SECONDS or cooldownSeconds) must be 0 or more seconds, but is ${seconds}`
            );
        }
        this.milliseconds = seconds * 1000;
    }

    /** starts the user's cooldown, or returns false if it is still running */
    tryStart(userId: string) {
        this.removeFinished();
        if (this.startTimes.has(userId)) return false;
        this.startTimes.set(userId, Date.now());
        return true;
    }

    private removeFinished() {
        for (const [userId, startTime] of this.startTimes) {
            if (Date.now() - startTime >= this.milliseconds) this.startTimes.delete(userId);
        }
    }
}
