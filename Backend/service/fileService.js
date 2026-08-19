import s3Client from "../config/s3Config.js";

const uploadFileToS3 = async (file) => {
  const params = {
    Bucket: process.env.S3_BUCKET,
    Key: `${Date.now()}_${file.originalname}`,
    Body: file.buffer,
    ContentType: file.mimetype,
  };

  return s3Client.upload(params).promise();
};

export default { uploadFileToS3 };
