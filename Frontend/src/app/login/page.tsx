"use client";

import { Form, Input, Button, Typography, notification, Modal, Checkbox } from "antd";
import { useEffect, useState, Suspense } from "react";
import styles from "./login.module.css";
import NextLink from "next/link";
import LoginAnimation from "./components/LoginAnimation";
import { useAppContext } from "@/context/AppContext";
import { useSearchParams, useRouter } from "next/navigation";
import { PostLogin, PostForgotPassword, PostResetPassword } from "../services/api/login";
import { useAuth } from "@/context/AuthContext";
import { LockOutlined, MailOutlined, KeyOutlined } from "@ant-design/icons";

const { Title, Text, Link } = Typography;

function LoginContent() {
  const router = useRouter();
  const [api, contextHolder] = notification.useNotification();
  const { setCurrent, setFormSaved, setNavigateFrom } = useAppContext();
  const searchParams = useSearchParams();
  const error = searchParams.get('error');
  
  const { login } = useAuth();
  const [loading, setLoading] = useState(false);
  const [form] = Form.useForm();
  
  // Forgot Password States
  const [isForgotModalVisible, setIsForgotModalVisible] = useState(false);
  const [isResetModalVisible, setIsResetModalVisible] = useState(false);
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotLoading, setForgotLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [resetForm] = Form.useForm();

  useEffect(() => {
    setCurrent(0);
    setNavigateFrom("");
    setFormSaved(false);
  }, []);

  useEffect(() => {
    if (error) {
      api.error({
        message: 'Login Error',
        description: error,
        placement: 'topRight',
        duration: 5,
      });
    }
  }, [error, api]);

  const onFinish = async (values: any) => {
    setLoading(true);
    try {
      const response = await PostLogin({
        email: values.email,
        password: values.password
      });

      api.success({
        message: 'Login Successful',
        description: 'Welcome back to MinRV!',
        placement: 'topRight',
      });

      if (response.tokens) {
        login(response);
      }

      setTimeout(() => {
        router.push("/projects");
      }, 1000);

    } catch (err: any) {
      api.error({
        message: 'Login Failed',
        description: err.message || 'Please check your credentials and try again.',
        placement: 'topRight',
      });
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (values: { email: string }) => {
    setForgotLoading(true);
    try {
      await PostForgotPassword({ email: values.email });
      setForgotEmail(values.email);
      setIsForgotModalVisible(false);
      setIsResetModalVisible(true);
      api.success({
        message: 'Code Sent',
        description: 'Verification code has been sent to your email.',
        placement: 'topRight',
      });
    } catch (err: any) {
      api.error({
        message: 'Request Failed',
        description: err.message,
        placement: 'topRight',
      });
    } finally {
      setForgotLoading(false);
    }
  };

  const handleResetSubmit = async (values: any) => {
    setResetLoading(true);
    try {
      await PostResetPassword({
        email: forgotEmail,
        code: values.code,
        newPassword: values.newPassword
      });
      setIsResetModalVisible(false);
      resetForm.resetFields();
      api.success({
        message: 'Password Reset Successful',
        description: 'You can now login with your new password.',
        placement: 'topRight',
      });
    } catch (err: any) {
      api.error({
        message: 'Reset Failed',
        description: err.message,
        placement: 'topRight',
      });
    } finally {
      setResetLoading(false);
    }
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <title>MinRV | Login</title>

      {/* Animated Clouds */}
      <img src="/cloud.png" alt="cloud" className={styles.cloud1} />
      <img src="/cloud.png" alt="cloud" className={styles.cloud2} />
      <img src="/cloud.png" alt="cloud" className={styles.cloud3} />

      {/* CO2 Bubbles Animation */}
      <div className={styles.co2Container}>
        {[...Array(15)].map((_, i) => (
          <div
            key={i}
            className={styles.co2Bubble}
            style={{
              left: `${Math.random() * 100}%`,
              animationDelay: `${Math.random() * 5}s`,
              animationDuration: `${8 + Math.random() * 4}s`,
              width: `${10 + Math.random() * 20}px`,
              height: `${10 + Math.random() * 20}px`,
            }}
          >
            CO₂
          </div>
        ))}
      </div>

      <div className={styles.left1}>
        <div className={styles.formBox}>
          {/* Mobile Logo */}
          <div className={styles.mobileLogo}>
            <NextLink href="/" className={styles.mobileLogoText}>
              Min<span>RV</span>
            </NextLink>
            <div className={styles.mobileTagline}>Digital MRV</div>
          </div>

          <Title level={1} className={styles.mainTitle}>
            Welcome Back
          </Title>
          <div className={styles.subtext}>
            Enter your credentials to access your dashboard
          </div>

          <Form
            form={form}
            name="login"
            layout="vertical"
            onFinish={onFinish}
            requiredMark={false}
            className={styles.formInnerCon}
            style={{ marginTop: '30px' }}
          >
            <Form.Item
              label="Email Address"
              name="email"
              rules={[
                { required: true, message: 'Please enter your email' },
                { type: 'email', message: 'Please enter a valid email' }
              ]}
            >
              <Input 
                prefix={<MailOutlined className={styles.inputIcon} />} 
                placeholder="email@example.com" 
                size="large"
                className={styles.modernInput}
              />
            </Form.Item>

            <Form.Item
              label="Password"
              name="password"
              rules={[{ required: true, message: 'Please enter your password' }]}
            >
              <Input.Password
                prefix={<LockOutlined className={styles.inputIcon} />}
                placeholder="Enter password"
                size="large"
                className={styles.modernInput}
              />
            </Form.Item>

            <div className={styles.extra}>
              <Link 
                className={styles.forgotLink}
                onClick={() => setIsForgotModalVisible(true)}
              >
                Forgot Password?
              </Link>
            </div>

            <Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                className={styles.loginBtn}
                loading={loading}
                block
                size="large"
              >
                Sign In
              </Button>
            </Form.Item>

            <div className={styles.footerText}>
              Don't have an account?{' '}
              <NextLink href="/register" className={styles.registerLink}>
                Register Now
              </NextLink>
            </div>
          </Form>
        </div>
      </div>

      <div className={styles.right}>
        <div className={styles.rightContent}>
          <LoginAnimation />

          <div className={styles.rightOverlay}>
            <div className={styles.logoContainer}>
              <NextLink href="/" className={styles.logoName}>
                Min<span>RV</span>
              </NextLink>
            </div>

            <div className={styles.brand}>
              <strong>Digital MRV</strong>
            </div>
            <div className={styles.subtitle}>
              An AI-Based Carbon Removal Platform
            </div>

            <div className={styles.featuresList}>
              <div className={styles.featureItem}>
                <div className={styles.featureIcon}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path d="M12 2L2 7L12 12L22 7L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M2 17L12 22L22 17" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M2 12L12 17L22 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <span>Real-time Carbon Tracking</span>
              </div>
              <div className={styles.featureItem}>
                <div className={styles.featureIcon}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path d="M12 2L15.09 8.26L22 9.27L17 14.14L18.18 21.02L12 17.77L5.82 21.02L7 14.14L2 9.27L8.91 8.26L12 2Z" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <span>AI-Powered Analytics</span>
              </div>
              <div className={styles.featureItem}>
                <div className={styles.featureIcon}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
                    <path d="M9 11L12 14L22 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M21 12V19C21 19.5304 20.7893 20.0391 20.4142 20.4142C20.0391 20.7893 19.5304 21 19 21H5C4.46957 21 3.96086 20.7893 3.58579 20.4142C3.21071 20.0391 3 19.5304 3 19V5C3 4.46957 3.21071 3.96086 3.58579 3.58579C3.96086 3.21071 4.46957 3 5 3H16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </div>
                <span>Verified Carbon Credits</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Forgot Password Modal */}
      <Modal
        title="Forgot Password"
        open={isForgotModalVisible}
        onCancel={() => setIsForgotModalVisible(false)}
        footer={null}
        destroyOnHidden
      >
        <Form layout="vertical" onFinish={handleForgotSubmit}>
          <p className={styles.subtext} style={{ textAlign: 'left', marginBottom: '20px' }}>
            Enter your email address and we'll send you a code to reset your password.
          </p>
          <Form.Item
            label="Email Address"
            name="email"
            rules={[{ required: true, message: 'Please enter your email' }, { type: 'email' }]}
          >
            <Input prefix={<MailOutlined />} placeholder="email@example.com" size="large" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={forgotLoading} className={styles.loginBtn}>
            Send Reset Code
          </Button>
        </Form>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        title="Reset Password"
        open={isResetModalVisible}
        onCancel={() => setIsResetModalVisible(false)}
        footer={null}
        destroyOnHidden
      >
        <Form form={resetForm} layout="vertical" onFinish={handleResetSubmit}>
          <p className={styles.subtext} style={{ textAlign: 'left', marginBottom: '20px' }}>
            Enter the 6-digit code sent to <strong>{forgotEmail}</strong> and choose a new password.
          </p>
          <Form.Item
            label="Verification Code"
            name="code"
            rules={[{ required: true, message: 'Please enter the code' }, { len: 6, message: 'Code must be 6 digits' }]}
          >
            <Input prefix={<KeyOutlined />} placeholder="123456" size="large" maxLength={6} />
          </Form.Item>
          <Form.Item
            label="New Password"
            name="newPassword"
            rules={[
              { required: true, message: 'Please enter new password' },
              { min: 6, message: 'Min 6 characters' },
              { pattern: /^(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*])/, message: 'Must include uppercase, number & special char' }
            ]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder="New password" size="large" />
          </Form.Item>
          <Form.Item
            label="Confirm New Password"
            name="confirmPassword"
            dependencies={['newPassword']}
            rules={[
              { required: true, message: 'Please confirm password' },
              ({ getFieldValue }) => ({
                validator(_, value) {
                  if (!value || getFieldValue('newPassword') === value) return Promise.resolve();
                  return Promise.reject(new Error('Passwords do not match'));
                }
              })
            ]}
          >
            <Input.Password prefix={<LockOutlined />} placeholder="Confirm new password" size="large" />
          </Form.Item>
          <Button type="primary" htmlType="submit" block size="large" loading={resetLoading} className={styles.loginBtn}>
            Reset Password
          </Button>
        </Form>
      </Modal>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div>Loading...</div>}>
      <LoginContent />
    </Suspense>
  );
}
