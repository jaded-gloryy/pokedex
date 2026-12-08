import express from 'express';
import { createPlayer, findPlayerNamed, getPlayer, updatePlayerName, deletePlayer } from '../controllers/playerController.js';

const playersRouter = express.Router();

playersRouter.post('/', createPlayer);           // { name }
playersRouter.get('/', findPlayerNamed);         // ?name=
playersRouter.get('/:id', getPlayer);
playersRouter.patch('/:id', updatePlayerName);   // { name }
playersRouter.delete('/:id', deletePlayer);

export default playersRouter;
