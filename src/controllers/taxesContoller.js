import Taxes from "../models/TaxesModel.js";
import User from "../models/User.js";

// Add taxes (admin only, prevent duplicate active config)
export const createTaxes = async (req, res) => {
    const { IndianTDS, InternationalTDS, gst, companyCommission } = req.body;
    try {
        const admin = await User.findById(req.user._id);
        if (!admin) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }
        if (admin.role !== "admin") {
            return res.status(401).json({
                success: false,
                message: "Not authorized to access this route",
            });
        }
        // Check for existing tax config (if you want only one active config)
        const existing = await Taxes.findOne();
        if (existing) {
            return res.status(400).json({
                success: false,
                message: "Tax configuration already exists. Please update instead.",
            });
        }
        // Validate input
        if (
            IndianTDS == null || InternationalTDS == null || gst == null || companyCommission == null ||
            isNaN(IndianTDS) || isNaN(InternationalTDS) || isNaN(gst) || isNaN(companyCommission)
        ) {
            return res.status(400).json({
                success: false,
                message: "All fields (IndianTDS, InternationalTDS, gst, companyCommission) are required and must be numbers."
            });
        }
        if (
            IndianTDS < 0 || IndianTDS > 100 ||
            InternationalTDS < 0 || InternationalTDS > 100 ||
            gst < 0 || companyCommission < 0
        ) {
            return res.status(400).json({
                success: false,
                message: "TDS must be between 0 and 100. GST and companyCommission must be >= 0."
            });
        }
        const taxes = new Taxes({ IndianTDS, InternationalTDS, gst, companyCommission });
        await taxes.save();
        return res.status(201).json({
            success: true,
            message: "Tax configuration created successfully.",
            taxes
        });
    } catch (error) {
        console.error("Error creating taxes:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

// Update taxes (admin only, by ID)
export const updateTaxes = async (req, res) => {
    const { id } = req.params;
    const { IndianTDS, InternationalTDS, gst, companyCommission,paymentGateway } = req.body;
    try {
        const admin = await User.findById(req.user._id);
        if (!admin) {
            return res.status(404).json({
                success: false,
                message: "User not found",
            });
        }
        if (admin.role !== "admin") {
            return res.status(401).json({
                success: false,
                message: "Not authorized to access this route",
            });
        }
        // Validate input (allow partial update, but if present, must be valid)
        const updateFields = {};
        if (IndianTDS != null) {
            if (isNaN(IndianTDS) || IndianTDS < 0 || IndianTDS > 100) {
                return res.status(400).json({
                    success: false,
                    message: "IndianTDS must be a number between 0 and 100."
                });
            }
            updateFields.IndianTDS = IndianTDS;
        }
        if (InternationalTDS != null) {
            if (isNaN(InternationalTDS) || InternationalTDS < 0 || InternationalTDS > 100) {
                return res.status(400).json({
                    success: false,
                    message: "InternationalTDS must be a number between 0 and 100."
                });
            }
            updateFields.InternationalTDS = InternationalTDS;
        }
        if (gst != null) {
            if (isNaN(gst) || gst < 0) {
                return res.status(400).json({
                    success: false,
                    message: "GST must be a number >= 0."
                });
            }
            updateFields.gst = gst;
        }
        if (companyCommission != null) {
            if (isNaN(companyCommission) || companyCommission < 0) {
                return res.status(400).json({
                    success: false,
                    message: "companyCommission must be a number >= 0."
                });
            }
            updateFields.companyCommission = companyCommission;
        }
        if (paymentGateway != null) {
            if (isNaN(paymentGateway) || paymentGateway < 0) {
                return res.status(400).json({
                    success: false,
                    message: "companyCommission must be a number >= 0."
                });
            }
            updateFields.paymentGateway = paymentGateway;
        }
        if (Object.keys(updateFields).length === 0) {
            return res.status(400).json({
                success: false,
                message: "At least one field to update must be provided."
            });
        }
        const taxes = await Taxes.findByIdAndUpdate(id, updateFields, { new: true });
        if (!taxes) {
            return res.status(404).json({
                success: false,
                message: "Tax configuration not found."
            });
        }
        return res.status(200).json({
            success: true,
            message: "Tax configuration updated successfully.",
            taxes
        });
    } catch (error) {
        console.error("Error updating taxes:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};

export const findallTaxes = async (req, res) => {
    try {
        const all = await Taxes.find();
        return res.status(200).json({
            success: true,
            message: "Tax configuration(s) fetched successfully.",
            all
        });
    } catch (error) {
        console.error("Error fetching taxes:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
};
