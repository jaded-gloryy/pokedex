export const isValidPokemonId = ( id ) => {
    // what if i get number as a string?
    const idNum = Number(id)
    // console.log(`id num: ${idNum}`)
    console.log(`num is int? :${Number.isInteger(idNum)}`)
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
export const isValidMoveId = (id) =>
    (typeof id === 'number' || typeof id === 'string') && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(id));

// Player ids are any non-empty string until there's a user system.
export const isValidPlayerId = (id) => typeof id === 'string' && id.trim() !== '';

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