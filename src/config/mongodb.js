import mongoose from 'mongoose';

export const connectMongoDB = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is missing. Add your MongoDB Atlas URI to .env.');

  await mongoose.connect(uri, {
    dbName: process.env.MONGODB_DB_NAME || 'dnsllm',
    serverSelectionTimeoutMS: 15000
  });

  console.log('MongoDB Atlas connected successfully.');
  return mongoose.connection;
};

export const getVectorCollection = () => {
  if (mongoose.connection.readyState !== 1) {
    throw new Error('MongoDB Atlas is not connected.');
  }
  return mongoose.connection.db.collection(process.env.MONGODB_VECTOR_COLLECTION || 'document_chunks');
};
