import jwt from "jsonwebtoken";
import User from "../models/User.js";

export const protectRoute = async (req, res, next) => {
	try {
		console.log('🔄 [Auth] Middleware called for:', req.method, req.path);
		console.log('🔄 [Auth] Headers:', JSON.stringify(req.headers, null, 2));
		
		// Get token from headers
		const authHeader = req.headers.authorization;

		if (!authHeader || !authHeader.startsWith("Bearer ")) {
			return res.status(401).json({
				success: false,
				message: "Not authorized - No token provided",
			});
		}

		// Extract token (remove "Bearer " prefix)
		const token = authHeader.split(" ")[1];

		// Verify token
		const decoded = jwt.verify(token, process.env.JWT_SECRET);
		if (!decoded) {
			return res.status(401).json({
				success: false,
				message: "Not authorized - Invalid token",
			});
		}

		// Fetch user from DB
		const currentUser = await User.findById(decoded.id);
		if (!currentUser) {
			return res.status(401).json({
				success: false,
				message: "Not authorized - User not found",
			});
		}

		req.user = currentUser;
		next();
	} catch (error) {
		console.error("Error in auth middleware: ", error);

		if (error instanceof jwt.JsonWebTokenError) {
			return res.status(401).json({
				success: false,
				message: "Not authorized - Invalid token",
			});
		} else {
			return res.status(500).json({
				success: false,
				message: "Internal server error",
			});
		}
	}
};
