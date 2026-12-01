import express from 'express';
import { 
    attackPokemon,
    getBattleById, 
    leaveBattle, 
    startBattle,
    replaceActivePokemon,
    useItem } from '../controllers/battleController.js';

const battleRouter = express.Router();

battleRouter.post('/', startBattle);
battleRouter.get('/:id', getBattleById);
battleRouter.post('/attack', attackPokemon);
battleRouter.post('/replace-active', replaceActivePokemon);
battleRouter.post('/leave', leaveBattle);
battleRouter.post('/use-item', useItem);