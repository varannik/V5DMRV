import AWS from "aws-sdk";
import dotenv from "dotenv";

dotenv.config();

const region = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || "eu-west-1";

const s3Config = { region };

if (process.env.AWS_ACCESS_KEY_ID && process.env.AWS_SECRET_ACCESS_KEY) {
  s3Config.credentials = {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    ...(process.env.AWS_SESSION_TOKEN
      ? { sessionToken: process.env.AWS_SESSION_TOKEN }
      : {}),
  };
}

// When static keys are omitted, aws-sdk uses the default chain (ECS task role, env, ~/.aws/credentials).
const s3Client = new AWS.S3(s3Config);

export const BUCKET_NAME = process.env.S3_BUCKET_NAME || "dataoforpocdemo";

export default s3Client;
