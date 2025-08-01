import express from 'express'

import { protectRoute } from "../middleware/auth.js";
import {createTaxes,updateTaxes,findallTaxes} from "../controllers/taxesContoller.js"

const router = express.Router();

router.post('/',protectRoute,createTaxes);
router.put('/:id',protectRoute,updateTaxes);
router.get('/',findallTaxes);

export default router;
