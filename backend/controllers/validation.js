export const isValidPokemonId = ( id ) => {
    // what if i get number as a string?
    const idNum = Number(id)
    // console.log(`id num: ${idNum}`)
    if (!Number.isInteger(idNum)) {
        console.log('its not an int, so its not valid')
        return false}
    return id >= 0 && id <= 150;
}

export const isValidName = ( name ) => {
    // check that name only contains letters, no numbers or special chars
    return  /^[A-Za-z]+$/.test(name)
}

// Move ids are positive whole numbers or names with hyphens, e.g. 52 for ember or razor-wind. Accepts 52 or "52".
// Numbers can't be 0 or start with 0.
export const isValidMoveId = (id) =>
    (typeof id === 'number' || typeof id === 'string') && /^(?!0)[a-z0-9]+(-[a-z0-9]+)*$/.test(String(id));

// Lowercase only, the way Postgres returns them, so one id can't appear as two keys.
export const isUuid = (id) =>
    typeof id === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id);

// Player ids are the UUIDs of rows in the players table.
export const isValidPlayerId = isUuid;

// Error carrying the HTTP status the route should respond with.
export class HttpError extends Error {
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}

export const sendError = (res, error, logLabel) => {
    if (error instanceof HttpError) {
        res.status(error.status).send({ error: error.message });
        return;
    }
    console.error(logLabel, error);
    res.status(500).send({ error: 'Internal server error' });
};