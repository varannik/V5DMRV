// src/app/components/ProfileEditDrawer.tsx
import React, { useState, useEffect, useCallback } from 'react';
import { Drawer, Form, Input, Button, Avatar, message, Spin } from 'antd';
import { UserOutlined, CameraOutlined, LoadingOutlined } from '@ant-design/icons';
import { useDropzone } from 'react-dropzone';
import { 
  getUserProfile, 
  updateUserProfile, 
  getAvatarUploadUrl, 
  updateAvatarUrl,
  compressImage,
  uploadToS3,
  UserProfile 
} from '@/app/services/api/userProfile';
import { useAuth } from '@/context/AuthContext';
import styles from './ProfileEditDrawer.module.css';

interface ProfileEditDrawerProps {
  open: boolean;
  onClose: () => void;
}

const ProfileEditDrawer: React.FC<ProfileEditDrawerProps> = ({ open, onClose }) => {
  const [form] = Form.useForm();
  const { userId, login } = useAuth();
  const [loading, setLoading] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  // Fetch user profile when drawer opens
  useEffect(() => {
    if (open && userId) {
      fetchProfile();
    }
  }, [open, userId]);

  const fetchProfile = async () => {
    try {
      setLoading(true);
      const data = await getUserProfile();
      setProfile(data);
      setAvatarPreview(data.avatarUrl || null);
      form.setFieldsValue({
        name: data.name,
        email: data.email,
        phone: data.phone || '',
      });
    } catch (error: any) {
      message.error(error.message || 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  };

  // Handle file drop
  const onDrop = useCallback((acceptedFiles: File[]) => {
    const file = acceptedFiles[0];
    if (file) {
      // Validate file type
      if (!file.type.startsWith('image/')) {
        message.error('Please upload an image file');
        return;
      }

      // Validate file size (5MB max)
      if (file.size > 5 * 1024 * 1024) {
        message.error('Image size must be less than 5MB');
        return;
      }

      setSelectedFile(file);
      
      // Create preview
      const reader = new FileReader();
      reader.onload = (e) => {
        setAvatarPreview(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  }, []);

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    onDrop,
    accept: {
      'image/*': ['.png', '.jpg', '.jpeg', '.webp']
    },
    multiple: false,
    maxSize: 5 * 1024 * 1024,
  });

  // Handle avatar upload
  const handleAvatarUpload = async (): Promise<string | null> => {
    if (!selectedFile) return profile?.avatarUrl || null;

    try {
      setUploadingAvatar(true);

      // Step 1: Compress image
      const compressedFile = await compressImage(selectedFile);

      // Step 2: Get presigned URL
      const { uploadUrl, fileUrl } = await getAvatarUploadUrl(
        compressedFile.name,
        compressedFile.type
      );

      // Step 3: Upload to S3
      await uploadToS3(compressedFile, uploadUrl);

      // Step 4: Update avatar URL in Cognito
      await updateAvatarUrl(fileUrl);

      message.success('Avatar updated successfully');
      return fileUrl;
    } catch (error: any) {
      message.error(error.message || 'Failed to upload avatar');
      throw error;
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleSubmit = async (values: any) => {
    try {
      setLoading(true);
  
      // Upload avatar if changed
      let newAvatarUrl: string | null | undefined = profile?.avatarUrl;
      if (selectedFile) {
        const uploadedUrl = await handleAvatarUpload();
        newAvatarUrl = uploadedUrl || profile?.avatarUrl;
      }
  
      // Update profile
      const updatedProfile = await updateUserProfile({
        name: values.name,
        phone: values.phone,
      });
  
      // Update auth context with new data
      const authData = localStorage.getItem('auth');
      if (authData) {
        const parsed = JSON.parse(authData);
        const updatedAuth = {
          ...parsed,
          name: updatedProfile.name,
          email: updatedProfile.email,
          avatarUrl: newAvatarUrl || undefined,
        };
        localStorage.setItem('auth', JSON.stringify(updatedAuth));
        
        // Trigger auth context update
        login({
          ...parsed,
          name: updatedProfile.name,
          email: updatedProfile.email,
          avatarUrl: newAvatarUrl || undefined,
        });
      }
  
      message.success('Profile updated successfully');
      setSelectedFile(null);
      
      // Wait a moment for the success message to show, then close
      setTimeout(() => {
        onClose();
      }, 1500);
    } catch (error: any) {
      message.error(error.message || 'Failed to update profile');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Drawer
      title="Edit Profile"
      placement="right"
      width={480}
      onClose={onClose}
      open={open}
      destroyOnHidden={true}
      footer={
        <div style={{ textAlign: 'right' }}>
          <Button onClick={onClose} style={{ marginRight: 8 }}>
            Cancel
          </Button>
          <Button 
            type="primary" 
            onClick={() => form.submit()} 
            loading={loading || uploadingAvatar}
            style={{ backgroundColor: '#ff914d' }}
          >
            Save Changes
          </Button>
        </div>
      }
    >
      {loading && !profile ? (
        <div className={styles.loadingContainer}>
          <Spin size="large" />
        </div>
      ) : (
        <Form
          form={form}
          layout="vertical"
          onFinish={handleSubmit}
          className={styles.profileForm}
          preserve={false}
        >
          {/* Avatar Upload */}
          <div className={styles.avatarSection}>
            <div className={styles.avatarContainer}>
              <Avatar
                size={120}
                src={avatarPreview}
                icon={!avatarPreview && <UserOutlined />}
                className={styles.avatar}
              />
              {uploadingAvatar && (
                <div className={styles.avatarOverlay}>
                  <Spin indicator={<LoadingOutlined style={{ fontSize: 32, color: '#fff' }} />} />
                </div>
              )}
            </div>

            <div {...getRootProps()} className={styles.uploadArea}>
              <input {...getInputProps()} />
              <Button 
                icon={<CameraOutlined />} 
                className={styles.uploadButton}
                disabled={uploadingAvatar}
              >
                {isDragActive ? 'Drop image here' : 'Change Avatar'}
              </Button>
              <p className={styles.uploadHint}>
                PNG, JPG or WEBP (Max 5MB)
              </p>
            </div>
          </div>

          {/* Name Field */}
          <Form.Item
            label="Full Name"
            name="name"
            rules={[
              { required: true, message: 'Please enter your name' },
              { min: 2, message: 'Name must be at least 2 characters' },
            ]}
          >
            <Input size="large" placeholder="Enter your full name" />
          </Form.Item>

          {/* Email Field (Read-only) */}
          <Form.Item label="Email Address" name="email">
            <Input size="large" disabled />
          </Form.Item>

          {/* Phone Field */}
          <Form.Item
            label="Phone Number"
            name="phone"
            rules={[
              {
                pattern: /^[+]?[(]?[0-9]{1,4}[)]?[-\s.]?[(]?[0-9]{1,4}[)]?[-\s.]?[0-9]{1,9}$/,
                message: 'Please enter a valid phone number',
              },
            ]}
          >
            <Input size="large" placeholder="+1 (555) 123-4567" />
          </Form.Item>
        </Form>
      )}
    </Drawer>
  );
};

export default ProfileEditDrawer;