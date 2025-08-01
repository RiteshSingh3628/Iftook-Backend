import mongoose from "mongoose";


const interestSchema = new mongoose.Schema({
  name: {
    type: String,
    required: true,
    unique: true, // Each interest should be unique
    trim: true
  },
  created_at:{
    type:Date,
    default: Date.now()
  }
  
});

export default mongoose.model("Interest", interestSchema);