import express from "express";

import {getAllIntrests,addInterest,removeInterest} from "../controllers/interestController.js"
import { protectRoute } from "../middleware/auth.js";

const router = express.Router();

router.get('/',protectRoute,getAllIntrests)
router.post('/',protectRoute,addInterest)
router.delete('/:id', protectRoute, removeInterest);

export default router;

