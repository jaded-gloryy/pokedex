// Battles are short-lived, so they're kept in memory and lost on restart.
const battles = new Map();
const queues = new Map();

export const getBattle = (id) => battles.get(id);

export const saveBattle = (battle) => {
    battles.set(battle.id, battle);
};

// Runs changes to one battle one at a time, so two players acting
// together can't overwrite each other's pending actions.
export const updateBattle = (id, change) => {
    const previous = queues.get(id) ?? Promise.resolve();
    const run = previous.then(() => change(battles.get(id)));
    queues.set(id, run.catch(() => {}));
    return run;
};

// Used by the tests to start each run with no battles.
export const clearBattles = () => {
    battles.clear();
    queues.clear();
};
