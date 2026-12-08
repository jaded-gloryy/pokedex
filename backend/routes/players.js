import express from 'express';
import {
    createPlayer,
    findPlayerNamed,
    getPlayer,
    updatePlayerName,
    deletePlayer,
    requirePlayer,
    getTeam,
    addToTeam,
    removeFromTeam,
} from '../controllers/playerController.js';
import pokemonRouter from './pokemon.js';

const playersRouter = express.Router();

playersRouter.post('/', createPlayer);           // { name }
playersRouter.get('/', findPlayerNamed);         // ?name=
playersRouter.get('/:id', getPlayer);
playersRouter.patch('/:id', updatePlayerName);   // { name }
playersRouter.delete('/:id', deletePlayer);

// The player's own pokedex: the same routes as /pokemon, e.g. GET ?search=, POST { id }, GET /wild
playersRouter.use('/:playerId/pokemon', requirePlayer, pokemonRouter);

// The player's saved team, up to 6 pokemon from their pokedex
playersRouter.get('/:playerId/team', requirePlayer, getTeam);
playersRouter.post('/:playerId/team', requirePlayer, addToTeam);                 // { pokemonId }
playersRouter.delete('/:playerId/team/:pokemonId', requirePlayer, removeFromTeam);

export default playersRouter;
