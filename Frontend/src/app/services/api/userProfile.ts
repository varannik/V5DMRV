// src/services/api/userProfile.ts
import apiClient, { API_BASE_URL } from "../schema";
import Compressor from "compressorjs";

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  phone?: string;
  avatarUrl?: string;
}

export interface UpdateProfilePayload {
  name?: string;
  phone?: string;
}

// Get current user profile from Cognito
export const getUserProfile = async (): Promise<UserProfile> => {
  return apiClient<UserProfile>('users/profile', {
    method: 'GET',
  });
};

// Update user profile in Cognito
export const updateUserProfile = async (payload: UpdateProfilePayload): Promise<UserProfile> => {
  return apiClient<UserProfile>('users/profile', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
};

// Get presigned URL for S3 upload
export const getAvatarUploadUrl = async (fileName: string, fileType: string): Promise<{ uploadUrl: string; fileUrl: string }> => {
  return apiClient<{ uploadUrl: string; fileUrl: string }>('users/avatar/upload-url', {
    method: 'POST',
    body: JSON.stringify({ fileName, fileType }),
  });
};

// Update avatar URL in Cognito after successful upload
export const updateAvatarUrl = async (avatarUrl: string): Promise<UserProfile> => {
  return apiClient<UserProfile>('users/avatar', {
    method: 'PUT',
    body: JSON.stringify({ avatarUrl }),
  });
};

// Compress image before upload
export const compressImage = (file: File): Promise<File> => {
  return new Promise((resolve, reject) => {
    new Compressor(file, {
      quality: 0.8,
      maxWidth: 400,
      maxHeight: 400,
      convertSize: 1000000, // Convert to JPEG if larger than 1MB
      success(result) {
        const compressedFile = new File([result], file.name, {
          type: result.type,
          lastModified: Date.now(),
        });
        resolve(compressedFile);
      },
      error(err) {
        reject(err);
      },
    });
  });
};

// Upload file to S3 using presigned URL
export const uploadToS3 = async (file: File, uploadUrl: string): Promise<void> => {
  const response = await fetch(uploadUrl, {
    method: 'PUT',
    body: file,
    headers: {
      'Content-Type': file.type,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to upload file to S3');
  }
};