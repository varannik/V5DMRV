"use client";

import { Form, Input, Button, Typography, notification, Modal } from "antd";
import { useRouter } from "next/navigation";
import NextLink from "next/link";
import { useState, useEffect } from "react";
import styles from "../login/login.module.css";
import LoginAnimation from "../login/components/LoginAnimation";
import { PostRegister, VerifyOTP, ResendOTP } from "../services/api/postRegister";
import { 
  UserOutlined, 
  MailOutlined, 
  LockOutlined, 
  BankOutlined, 
  PhoneOutlined, 
  SafetyCertificateOutlined,
  KeyOutlined
} from "@ant-design/icons";

const { Title, Text } = Typography;

export default function RegisterPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [loadingOtp, setLoadingOtp] = useState(false);
  const [loadingResend, setLoadingResend] = useState(false);
  const [api, contextHolder] = notification.useNotification();
  const [form] = Form.useForm();
  
  // OTP states
  const [isOtpModalVisible, setIsOtpModalVisible] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [otp, setOtp] = useState("");
  
  // Registration state
  const [isRegistrationPending, setIsRegistrationPending] = useState(false);
  
  // Resend email modal state
  const [isResendEmailModalVisible, setIsResendEmailModalVisible] = useState(false);
  const [resendEmail, setResendEmail] = useState("");

  useEffect(() => {
    const registeredEmail = localStorage.getItem('registeredEmail');
    const registeredTimestamp = localStorage.getItem('registeredTimestamp');
    
    if (registeredEmail && registeredTimestamp) {
      const timestamp = parseInt(registeredTimestamp);
      const now = Date.now();
      const tenMinutesInMs = 10 * 60 * 1000;
      
      if (now - timestamp < tenMinutesInMs) {
        setUserEmail(registeredEmail);
        setIsRegistrationPending(true);
        
        api.info({
          message: 'Verification Pending',
          description: `You have a pending registration for ${registeredEmail}.`,
          placement: 'topRight',
          duration: 10,
        });
      } else {
        localStorage.removeItem('registeredEmail');
        localStorage.removeItem('registeredTimestamp');
        setIsRegistrationPending(false);
      }
    }
  }, [api]);

  const onFinish = async (values: any) => {
    if (isRegistrationPending) {
      setIsOtpModalVisible(true);
      return;
    }

    setLoading(true);
    const payload = {
      email: values.email,
      password: values.password,
      companyName: values.companyName,
      industry: values.industry,
      fullName: values.fullName,
      mobile: values.mobile,
      // New sign-ups default to a standard tenant user role; admin
      // privileges must be granted server-side, not selected by the user.
      role: "User",
    };

    try {
      const response = await PostRegister(payload);
      api.success({
        message: 'Registration Successful',
        description: 'Please check your email for the verification code.',
        placement: "topRight",
      });

      setUserEmail(values.email);
      setIsOtpModalVisible(true);
      setIsRegistrationPending(true);
      
      localStorage.setItem('registeredEmail', values.email);
      localStorage.setItem('registeredTimestamp', Date.now().toString());
      
      form.resetFields();
    } catch (error: any) {
      api.error({
        message: 'Registration Failed',
        description: error?.message || "Please try again.",
        placement: "topRight",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async () => {
    if (otp.length !== 6) {
      api.error({ message: "Please enter a 6-digit code", placement: "topRight" });
      return;
    }

    setLoadingOtp(true);
    try {
      await VerifyOTP({ email: userEmail, code: otp });
      
      localStorage.removeItem('registeredEmail');
      localStorage.removeItem('registeredTimestamp');
      
      setIsOtpModalVisible(false);
      setOtp("");
      setUserEmail("");
      setIsRegistrationPending(false);
      
      api.success({
        message: "Verification Successful!",
        description: "You can now login with your credentials.",
        placement: "topRight",
      });

      setTimeout(() => {
        router.push("/login");
      }, 1500);
    } catch (error: any) {
      api.error({
        message: "Verification Failed",
        description: error?.message || "Please check your code and try again.",
        placement: "topRight",
      });
    } finally {
      setLoadingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    setLoadingResend(true);
    try {
      await ResendOTP({ email: userEmail });
      api.success({
        message: "Code Resent",
        description: "Please check your email for the new verification code.",
        placement: "topRight",
      });
      setOtp("");
    } catch (error: any) {
      api.error({
        message: "Resend Failed",
        description: error?.message,
        placement: "topRight",
      });
    } finally {
      setLoadingResend(false);
    }
  };

  const handleResendEmailSubmit = async () => {
    if (!resendEmail) {
      api.error({ message: "Please enter your email address", placement: "topRight" });
      return;
    }

    setLoadingResend(true);
    try {
      await ResendOTP({ email: resendEmail });
      setIsResendEmailModalVisible(false);
      api.success({
        message: "Verification Code Sent!",
        description: `A 6-digit code has been sent to ${resendEmail}`,
        placement: "topRight",
      });
      setUserEmail(resendEmail);
      setOtp("");
      setIsOtpModalVisible(true);
    } catch (error: any) {
      api.error({
        message: "Failed to send code",
        description: error?.message,
        placement: "topRight",
      });
    } finally {
      setLoadingResend(false);
    }
  };

  return (
    <div className={styles.container}>
      {contextHolder}
      <title>MinRV | Register</title>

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
        <div className={styles.formBox} style={{ maxWidth: '600px', padding: '40px' }}>
          {/* Mobile Logo */}
          <div className={styles.mobileLogo}>
            <NextLink href="/" className={styles.mobileLogoText}>
              Min<span>RV</span>
            </NextLink>
          </div>

          <Title level={1} className={styles.mainTitle} style={{ fontSize: '32px' }}>
            Create Account
          </Title>
          <div className={styles.subtext}>
            Join MinRV to start managing your carbon assets
          </div>

          <Form
            form={form}
            name="register"
            layout="vertical"
            onFinish={onFinish}
            requiredMark={false}
            className={styles.formInnerCon}
            style={{ marginTop: '20px' }}
          >
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 20px' }}>
              <Form.Item
                label="Full Name"
                name="fullName"
                rules={[{ required: true, message: 'Required' }]}
              >
                <Input prefix={<UserOutlined />} placeholder="John Doe" size="large" />
              </Form.Item>

              <Form.Item
                label="Email Address"
                name="email"
                rules={[{ required: true, message: 'Required' }, { type: 'email' }]}
              >
                <Input prefix={<MailOutlined />} placeholder="john@example.com" size="large" />
              </Form.Item>

              <Form.Item
                label="Company Name"
                name="companyName"
                rules={[{ required: true, message: 'Required' }]}
              >
                <Input prefix={<BankOutlined />} placeholder="EcoCorp" size="large" />
              </Form.Item>

              <Form.Item
                label="Industry"
                name="industry"
                rules={[{ required: true, message: 'Required' }]}
              >
                <Input prefix={<SafetyCertificateOutlined />} placeholder="Renewables" size="large" />
              </Form.Item>

              <Form.Item
                label="Mobile Number"
                name="mobile"
                rules={[{ required: true, message: 'Required' }]}
              >
                <Input prefix={<PhoneOutlined />} placeholder="+1 234 567 890" size="large" />
              </Form.Item>

              <Form.Item
                label="Password"
                name="password"
                rules={[
                  { required: true, message: 'Required' },
                  { min: 6, message: 'Min 6 chars' },
                  { pattern: /^(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*])/, message: 'Uppercase, Number, Symbol' }
                ]}
              >
                <Input.Password prefix={<LockOutlined />} placeholder="••••••••" size="large" />
              </Form.Item>
            </div>

            <Form.Item
              label="Confirm Password"
              name="confirmPassword"
              dependencies={['password']}
              rules={[
                { required: true, message: 'Please confirm your password' },
                ({ getFieldValue }) => ({
                  validator(_, value) {
                    if (!value || getFieldValue('password') === value) return Promise.resolve();
                    return Promise.reject(new Error('Passwords do not match'));
                  }
                })
              ]}
            >
              <Input.Password prefix={<LockOutlined />} placeholder="••••••••" size="large" />
            </Form.Item>

            <Form.Item>
              <Button
                type="primary"
                htmlType="submit"
                className={styles.loginBtn}
                loading={loading}
                block
                size="large"
              >
                {isRegistrationPending ? 'Verify Existing Registration' : 'Create Account'}
              </Button>
            </Form.Item>

            <div className={styles.footerText}>
              Already have an account?{' '}
              <NextLink href="/login" className={styles.registerLink}>
                Sign In
              </NextLink>
            </div>

            {!isRegistrationPending && (
              <div style={{ textAlign: 'center', marginTop: '10px' }}>
                <Button type="link" onClick={() => setIsResendEmailModalVisible(true)} style={{ color: '#f46d1d' }}>
                  Resend Verification Code
                </Button>
              </div>
            )}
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
            <div className={styles.brand}><strong>Digital MRV</strong></div>
            <div className={styles.subtitle}>An AI-Based Carbon Removal Platform</div>
          </div>
        </div>
      </div>

      {/* OTP Modal */}
      <Modal
        title="Verify Email"
        open={isOtpModalVisible}
        onCancel={() => setIsOtpModalVisible(false)}
        footer={null}
        destroyOnHidden
        maskClosable={false}
      >
        <p className={styles.subtext} style={{ textAlign: 'left', marginBottom: '20px' }}>
          Enter the 6-digit code sent to <strong>{userEmail}</strong>.
        </p>
        <Input
          prefix={<KeyOutlined />}
          placeholder="123456"
          value={otp}
          onChange={(e) => setOtp(e.target.value)}
          maxLength={6}
          size="large"
          style={{ marginBottom: '20px' }}
        />
        <div style={{ display: 'flex', gap: '15px' }}>
          <Button className={styles.resendbtn} onClick={handleResendOtp} loading={loadingResend} size="large" block>
            Resend
          </Button>
          <Button className={styles.loginBtn} type="primary" onClick={handleVerifyOtp} loading={loadingOtp} size="large" block>
            Verify
          </Button>
        </div>
      </Modal>

      {/* Resend Email Modal */}
      <Modal
        title="Resend Code"
        open={isResendEmailModalVisible}
        onCancel={() => setIsResendEmailModalVisible(false)}
        footer={null}
        destroyOnHidden
      >
        <p className={styles.subtext} style={{ textAlign: 'left', marginBottom: '20px' }}>
          Enter your email to receive a new verification code.
        </p>
        <Input
          prefix={<MailOutlined />}
          placeholder="email@example.com"
          value={resendEmail}
          onChange={(e) => setResendEmail(e.target.value)}
          size="large"
          style={{ marginBottom: '20px' }}
        />
        <Button className={styles.loginBtn} type="primary" onClick={handleResendEmailSubmit} loading={loadingResend} size="large" block>
          Send Code
        </Button>
      </Modal>
    </div>
  );
}
