import express from 'express';
import { 
    addToTeam,
    attackPokemon,
    createBattle,
    getBattleById, 
    leaveBattle, 
    removeFromTeam,
    startBattle,
    replaceActivePokemon,
    useItem } from '../controllers/battleController.js';

const battleRouter = express.Router();

battleRouter.post('/', createBattle);                               // { playerIds, opponent?, items? }
battleRouter.get('/:id', getBattleById);
battleRouter.post('/:id/team', addToTeam);                          // { playerId, pokemonId }
battleRouter.delete('/:id/team/:pokemonId', removeFromTeam);        // { playerId }
battleRouter.post('/:id/start', startBattle);                       // { playerId }
battleRouter.post('/:id/attack', attackPokemon);                    // { playerId, moveId }
battleRouter.post('/:id/replace-active', replaceActivePokemon);     // { playerId, pokemonId }
battleRouter.post('/:id/leave', leaveBattle);                       // { playerId }
battleRouter.post('/:id/use-item', useItem);                        // { playerId, itemName, pokemonId? }

export default battleRouter;
