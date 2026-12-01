import express from 'express';
import { 
    attackPokemon,
    getBattleById, 
    leaveBattle, 
    startBattle,
    replaceActivePokemon,
    useItem } from '../controllers/battleController.js';

const battleRouter = express.Router();

battleRouter.post('/', startBattle);                                // POST /battle
battleRouter.get('/:id', getBattleById);                            // GET /battle/:id
battleRouter.post('/:id/attack', attackPokemon);                    // { playerId, moveId }
battleRouter.post('/:id/replace-active', replaceActivePokemon);     // { playerId, pokemonId }
battleRouter.post('/:id/leave', leaveBattle);                       // { playerId }
battleRouter.post('/:id/use-item', useItem);                        // { playerId, itemName, pokemonId? }

export default battleRouter;
