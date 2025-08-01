import IntrestModel from "../models/IntrestModel.js";

export const getAllIntrests = async(req,res)=>{
    try {
        const interests = await IntrestModel.find().select('name');

        
        return res.status(200).json({
            success: true,
            interests
        });

    } catch (error) {
        console.error("Getting intrests error:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
        
    }
}

export const addInterest = async(req,res)=>{
    try {
        const {name} = req.body;
        if(name === "" ){
            res.status(404).send({success:false, message:"cannot add empty interest"})
        }
        const newInterest = new IntrestModel({
            name:name
        })
        await newInterest.save();
        return res.status(200).json({
            success: true,
            message: "Intrest added successfully.",
            
        });

    } catch (error) {
        console.error("Adding intrests error:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
        
    }
}


export const removeInterest = async(req,res)=>{
    try {
        const id = req.params.id;
        const deleted  = await IntrestModel.findByIdAndDelete(id);
        if(!deleted){
            return res.status(404).json({ success: false, message: "interest not found" });
        }
        return res.status(200).json({ success: true, message: "interest deleted successfully" })

        
    } catch (error) {
        console.error("Removing intrests error:", error);
        return res.status(500).json({
            success: false,
            message: "Internal server error",
            error: error.message
        });
    }
}

