import mongoose from "mongoose";

const taxSchema = new mongoose.Schema({
    IndianTDS:{
        type:Number,
        required:true,
        min:0,
        max:100
    },
    InternationalTDS:{
        type:Number,
        required:true,
        min:0,
        max:100
    },
    gst:{
        type:Number,
        required:true,
        min:0,
        max:100
    },
    companyCommission:{
        type:Number,
        required:true
    },
    paymentGateway:{
        type:Number,
        default:2.5,
    },
    
},{ timestamps: true }); //adds createdAt and updatedAt

export default mongoose.model("Taxes", taxSchema);
