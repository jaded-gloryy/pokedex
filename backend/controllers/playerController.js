import { isValidPlayerId, sendError } from './validation.js';
import {
    COMPUTER_PLAYER_ID,
    DEFAULT_PLAYER_ID,
    createPlayer as insertPlayer,
    findPlayer,
    findPlayerByName,
    renamePlayer,
    deletePlayer as removePlayer,
    getTeam as findTeam,
    addToTeam as addTeamMember,
    removeFromTeam as removeTeamMember,
    MAX_TEAM_SIZE,
} from '../store.js';
import { isValidPokemonId } from './validation.js';
import { forgetBattles } from '../battleStore.js';

// player = { id: UUID, name: String, team: [pokemon id], createdAt: String }

export const MAX_NAME_LENGTH = 24;

// Names are trimmed. Returns the trimmed name, or null if it isn't usable.
const cleanName = (name) => {
    if (typeof name !== 'string') return null;
    const trimmed = name.trim();
    return trimmed.length >= 1 && trimmed.length <= MAX_NAME_LENGTH ? trimmed : null;
};

const nameError = { error: `name must be 1 to ${MAX_NAME_LENGTH} characters.` };

// The seeded players everything else relies on: the shared pokedex belongs to the
// default player and battles against the computer use the computer player.
const isSeededPlayer = (id) => id === DEFAULT_PLAYER_ID || id === COMPUTER_PLAYER_ID;

// Checks :id and sends the error if it's bad. Returns true if the request can go on.
const checkPlayerId = (id, res) => {
    if (!isValidPlayerId(id)) {
        res.status(400).send({ error: 'Player id must be a UUID.' });
        return false;
    }
    return true;
};

// POST /players body = { name }
export const createPlayer = async (req, res) => {
    const name = cleanName(req.body?.name);
    if (!name) {
        res.status(400).send(nameError);
        return;
    }
    try {
        if (await findPlayerByName(name)) {
            res.status(409).send({ error: `The name ${name} is taken.` });
            return;
        }
        res.status(201).send(await insertPlayer(name));
    } catch (error) {
        sendError(res, error, 'Error creating player:');
    }
};

// GET /players?name=
// Finds a player by name, ignoring case. Stands in for signing in until there are passwords.
export const findPlayerNamed = async (req, res) => {
    const name = cleanName(req.query.name);
    if (!name) {
        res.status(400).send(nameError);
        return;
    }
    try {
        const player = await findPlayerByName(name);
        if (!player || player.id === COMPUTER_PLAYER_ID) {
            res.status(404).send({ error: `No trainer is named ${name}.` });
            return;
        }
        res.status(200).send(player);
    } catch (error) {
        sendError(res, error, 'Error finding player:');
    }
};

// GET /players/:id
export const getPlayer = async (req, res) => {
    const { id } = req.params;
    if (!checkPlayerId(id, res)) return;
    try {
        const player = await findPlayer(id);
        if (!player) {
            res.status(404).send({ error: 'Player not found.' });
            return;
        }
        res.status(200).send(player);
    } catch (error) {
        sendError(res, error, 'Error getting player:');
    }
};

// PATCH /players/:id body = { name }
export const updatePlayerName = async (req, res) => {
    const { id } = req.params;
    if (!checkPlayerId(id, res)) return;
    if (id === COMPUTER_PLAYER_ID) {
        res.status(403).send({ error: 'The computer player cannot be renamed.' });
        return;
    }
    const name = cleanName(req.body?.name);
    if (!name) {
        res.status(400).send(nameError);
        return;
    }
    try {
        const taken = await findPlayerByName(name);
        if (taken && taken.id !== id) {
            res.status(409).send({ error: `The name ${name} is taken.` });
            return;
        }
        const player = await renamePlayer(id, name);
        if (!player) {
            res.status(404).send({ error: 'Player not found.' });
            return;
        }
        res.status(200).send(player);
    } catch (error) {
        sendError(res, error, 'Error renaming player:');
    }
};

// DELETE /players/:id
// Also deletes the battles the player was in.
export const deletePlayer = async (req, res) => {
    const { id } = req.params;
    if (!checkPlayerId(id, res)) return;
    if (isSeededPlayer(id)) {
        res.status(403).send({ error: 'This player is built in and cannot be deleted.' });
        return;
    }
    try {
        const battleIds = await removePlayer(id);
        if (!battleIds) {
            res.status(404).send({ error: 'Player not found.' });
            return;
        }
        forgetBattles(battleIds);
        res.status(204).send();
    } catch (error) {
        sendError(res, error, 'Error deleting player:');
    }
};

// For routes under /players/:playerId: checks the id and that the player exists.
export const requirePlayer = async (req, res, next) => {
    const { playerId } = req.params;
    if (!checkPlayerId(playerId, res)) return;
    try {
        if (!(await findPlayer(playerId))) {
            res.status(404).send({ error: 'Player not found.' });
            return;
        }
        next();
    } catch (error) {
        sendError(res, error, 'Error finding player:');
    }
};

// GET /players/:playerId/team
// The saved team as pokedex entries, leader first.
export const getTeam = async (req, res) => {
    try {
        res.status(200).send(await findTeam(req.params.playerId));
    } catch (error) {
        sendError(res, error, 'Error getting team:');
    }
};

// POST /players/:playerId/team body = { pokemonId }
// Adds a pokemon from the player's pokedex to the end of their team. Returns the team.
export const addToTeam = async (req, res) => {
    const { playerId } = req.params;
    const pokemonId = Number(req.body?.pokemonId);
    if (!isValidPokemonId(req.body?.pokemonId)) {
        res.status(400).send({ error: 'pokemonId must be an integer between 0 and 150.' });
        return;
    }
    try {
        const result = await addTeamMember(playerId, pokemonId);
        const errors = {
            'not-owned': [404, `Pokemon ${pokemonId} is not in your pokedex.`],
            'already-on-team': [409, `Pokemon ${pokemonId} is already on your team.`],
            full: [409, `A team can have at most ${MAX_TEAM_SIZE} pokemon.`],
        };
        if (errors[result]) {
            const [status, error] = errors[result];
            res.status(status).send({ error });
            return;
        }
        res.status(201).send(await findTeam(playerId));
    } catch (error) {
        sendError(res, error, 'Error adding to team:');
    }
};

// DELETE /players/:playerId/team/:pokemonId
// Returns the team.
export const removeFromTeam = async (req, res) => {
    const { playerId, pokemonId } = req.params;
    if (!isValidPokemonId(pokemonId)) {
        res.status(400).send({ error: 'pokemonId must be an integer between 0 and 150.' });
        return;
    }
    try {
        if (!(await removeTeamMember(playerId, Number(pokemonId)))) {
            res.status(404).send({ error: `Pokemon ${pokemonId} is not on your team.` });
            return;
        }
        res.status(200).send(await findTeam(playerId));
    } catch (error) {
        sendError(res, error, 'Error removing from team:');
    }
};
