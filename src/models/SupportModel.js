import mongoose from "mongoose";

const SupportSchema  = mongoose.Schema({
    email:{
        type:String,
        required:true
    },
    query:{
        type:String,
        required:true
    },
    note:{
        type:String,

    },
    status:{
        type:String,
        enum:["pending","processed"],
        default:"pending"
    },
    created_at:{
        type:Date,
        default:Date.now()

    }
    
})

export const SupportModel = mongoose.model("Support",SupportSchema);