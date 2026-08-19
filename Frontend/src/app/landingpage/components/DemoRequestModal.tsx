"use client";

import React, { useState } from 'react';
import { Modal, Form, Input, Select, DatePicker, TimePicker, message, Button, Row, Col } from 'antd';
import { 
  UserOutlined, 
  MailOutlined, 
  PhoneOutlined, 
  BankOutlined,
  IdcardOutlined,
  TeamOutlined,
  DollarOutlined,
  CalendarOutlined,
  ClockCircleOutlined,
  FileTextOutlined
} from '@ant-design/icons';
import styles from './DemoRequestModal.module.css';

const { Option } = Select;
const { TextArea } = Input;

interface DemoRequestModalProps {
  visible: boolean;
  onClose: () => void;
}

const DemoRequestModal: React.FC<DemoRequestModalProps> = ({ visible, onClose }) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (values: any) => {
    setLoading(true);
    try {
      // Format interested features - handle both array and string
      let interestedFeaturesStr = '';
      if (values.interestedFeatures) {
        if (Array.isArray(values.interestedFeatures)) {
          interestedFeaturesStr = values.interestedFeatures.join(', ');
        } else {
          interestedFeaturesStr = values.interestedFeatures;
        }
      }

      const formattedData = {
        fullName: values.fullName,
        email: values.email,
        organizationName: values.organizationName,
        designation: values.designation,
        phoneNumber: values.phoneNumber || '',
        companySize: values.companySize || '',
        industry: values.industry || '',
        demoRequirement: values.demoRequirement || '',
        preferredDate: values.preferredDate ? values.preferredDate.format('YYYY-MM-DD') : '',
        preferredTime: values.preferredTime ? values.preferredTime.format('h:mm A') : '',
        interestedFeatures: interestedFeaturesStr,
        budget: values.budget || '',
        timeline: values.timeline || '',
      };

      const apiUrl = process.env.NEXT_PUBLIC_API_URL || '/api/';
      const endpoint = `${apiUrl}demo-request/submit`;

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formattedData),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        message.success('🎉 Demo request submitted successfully! Check your email for confirmation.');
        form.resetFields();
        onClose();
      } else {
        message.error(data.message || 'Failed to submit demo request. Please try again.');
      }
    } catch (error) {
      console.error('Error submitting demo request:', error);
      message.error('Failed to submit demo request. Please check your connection and try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={null}
      open={visible}
      onCancel={onClose}
      footer={null}
      width={1200}
      className={styles.demoModal}
      destroyOnHidden
      centered
    >
      <div className={styles.modalHeader}>
        <h2 className={styles.modalTitle}>Request a Product Demo</h2>
        <p className={styles.modalSubtitle}>Complete the form below and we'll get back to you within 24 hours</p>
      </div>

      <Form
        form={form}
        layout="vertical"
        onFinish={handleSubmit}
        className={styles.demoForm}
      >
        {/* Row 1 - Contact Information */}
        <div className={styles.formRow}>
          <Form.Item
            name="fullName"
            label="Full Name"
            rules={[{ required: true, message: 'Required' }]}
            className={styles.formField}
          >
            <Input placeholder="John Doe" size="large" />
          </Form.Item>

          <Form.Item
            name="email"
            label="Work Email"
            rules={[
              { required: true, message: 'Required' },
              { type: 'email', message: 'Invalid email' }
            ]}
            className={styles.formField}
          >
            <Input placeholder="john@company.com" size="large" />
          </Form.Item>

          <Form.Item
            name="phoneNumber"
            label="Phone Number"
            className={styles.formField}
          >
            <Input placeholder="+1 (555) 123-4567" size="large" />
          </Form.Item>

          <Form.Item
            name="designation"
            label="Job Title"
            rules={[{ required: true, message: 'Required' }]}
            className={styles.formField}
          >
            <Input placeholder="e.g., Sustainability Director" size="large" />
          </Form.Item>
        </div>

        {/* Row 2 - Company Information */}
        <div className={styles.formRow}>
          <Form.Item
            name="organizationName"
            label="Company Name"
            rules={[{ required: true, message: 'Required' }]}
            className={styles.formField}
          >
            <Input placeholder="Your Company" size="large" />
          </Form.Item>

          <Form.Item
            name="industry"
            label="Industry"
            className={styles.formField}
          >
            <Select placeholder="Select industry" size="large" showSearch>
              <Option value="Energy">Energy & Utilities</Option>
              <Option value="Manufacturing">Manufacturing</Option>
              <Option value="Mining">Mining & Minerals</Option>
              <Option value="Oil & Gas">Oil & Gas</Option>
              <Option value="Carbon">Carbon Removal</Option>
              <Option value="Environmental">Environmental Services</Option>
              <Option value="Technology">Technology</Option>
              <Option value="Finance">Finance</Option>
              <Option value="Government">Government</Option>
              <Option value="Academia">Academia</Option>
              <Option value="Other">Other</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="companySize"
            label="Company Size"
            className={styles.formField}
          >
            <Select placeholder="Select size" size="large">
              <Option value="1-10">1-10</Option>
              <Option value="11-50">11-50</Option>
              <Option value="51-200">51-200</Option>
              <Option value="201-500">201-500</Option>
              <Option value="501-1000">501-1000</Option>
              <Option value="1000+">1000+</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="budget"
            label="Budget"
            className={styles.formField}
          >
            <Select placeholder="Select range" size="large">
              <Option value="<10k">&lt; $10K</Option>
              <Option value="10-50k">$10K-$50K</Option>
              <Option value="50-100k">$50K-$100K</Option>
              <Option value="100-500k">$100K-$500K</Option>
              <Option value="500k+">$500K+</Option>
              <Option value="TBD">Discuss later</Option>
            </Select>
          </Form.Item>
        </div>

        {/* Row 3 - Demo Preferences */}
        <div className={styles.formRow}>
          <Form.Item
            name="preferredDate"
            label="Preferred Date"
            className={styles.formField}
          >
            <DatePicker 
              style={{ width: '100%' }} 
              size="large"
              placeholder="Select date"
              format="YYYY-MM-DD"
            />
          </Form.Item>

          <Form.Item
            name="preferredTime"
            label="Preferred Time"
            className={styles.formField}
          >
            <TimePicker 
              style={{ width: '100%' }} 
              size="large"
              placeholder="Select time"
              format="h:mm A"
              use12Hours
            />
          </Form.Item>

          <Form.Item
            name="timeline"
            label="Implementation Timeline"
            className={styles.formField}
          >
            <Select placeholder="When to implement?" size="large">
              <Option value="Immediate">Immediate</Option>
              <Option value="1-3 months">1-3 months</Option>
              <Option value="3-6 months">3-6 months</Option>
              <Option value="6-12 months">6-12 months</Option>
              <Option value="Exploring">Exploring</Option>
            </Select>
          </Form.Item>

          <Form.Item
            name="interestedFeatures"
            label="Primary Interest"
            className={styles.formField}
          >
            <Select 
              mode="multiple" 
              placeholder="Select features" 
              size="large"
              maxTagCount={2}
            >
              <Option value="Digital MRV">Digital MRV</Option>
              <Option value="Monitoring">Monitoring</Option>
              <Option value="Validation">Validation</Option>
              <Option value="Credits">Carbon Credits</Option>
              <Option value="Compliance">Compliance</Option>
              <Option value="Analytics">Analytics</Option>
              <Option value="Registry">Registry</Option>
              <Option value="API">API</Option>
            </Select>
          </Form.Item>
        </div>

        {/* Row 4 - Additional Information */}
        <div className={styles.formRowFull}>
          <Form.Item
            name="demoRequirement"
            label="What would you like to see in the demo? (Optional)"
            className={styles.formFieldFull}
          >
            <TextArea 
              rows={3}
              placeholder="Tell us about your specific requirements..."
              maxLength={500}
              showCount
            />
          </Form.Item>
        </div>

        {/* Footer */}
        <div className={styles.formFooter}>
          <div className={styles.privacyNote}>
            <span className={styles.requiredNote}>* Required fields</span>
            <span className={styles.privacyText}>Your information is secure and will never be shared</span>
          </div>
          <div className={styles.buttonGroup}>
            <Button onClick={onClose} size="large" className={styles.cancelButton}>
              Cancel
            </Button>
            <Button 
              type="primary" 
              htmlType="submit" 
              loading={loading}
              size="large"
              className={styles.submitButton}
            >
              {loading ? 'Submitting...' : 'Submit Request'}
            </Button>
          </div>
        </div>
      </Form>
    </Modal>
  );
};

export default DemoRequestModal;

