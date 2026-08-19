import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dotenv.config();

// Create reusable transporter
const createTransporter = () => {
  // Check if SMTP credentials are configured
  if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
    console.warn('⚠️ SMTP credentials not configured. Skipping email sending.');
    return null;
  }

  return nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: parseInt(process.env.SMTP_PORT || '587', 10),
    secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
};

// Send demo request email
export const sendDemoRequestEmail = async (demoData) => {
  try {
    const transporter = createTransporter();

    // If SMTP is not configured, just log and return success (data is already saved to DB)
    if (!transporter) {
      console.warn('⚠️ SMTP not configured - emails not sent, but data saved successfully');
      return {
        success: true,
        message: 'Demo request saved (emails not sent - SMTP not configured)',
      };
    }

    const {
      fullName,
      email,
      organizationName,
      designation,
      phoneNumber,
      companySize,
      industry,
      demoRequirement,
      preferredDate,
      preferredTime,
      interestedFeatures,
      currentChallenges,
      budget,
      timeline,
    } = demoData;

    // Email to admin
    const adminMailOptions = {
      from: `"MinRV Demo Requests" <${process.env.SMTP_USER}>`,
      to: 'mohammed@4401.earth',
      subject: `🌱 New Demo Request from ${fullName} - ${organizationName}`,
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body {
              font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 800px;
              margin: 0 auto;
              background-color: #f5f5f5;
            }
            .container {
              background: linear-gradient(135deg, #FFF5ED 0%, #FFE8D6 50%, #FFF5ED 100%);
              padding: 0;
              border-radius: 12px;
              box-shadow: 0 4px 20px rgba(244, 109, 29, 0.15);
              overflow: hidden;
            }
            .header {
              background: linear-gradient(135deg, #f46d1d 0%, #ff9800 100%);
              color: white;
              padding: 30px;
              text-align: center;
            }
            .header h1 {
              margin: 0;
              font-size: 28px;
              font-weight: 600;
            }
            .header p {
              margin: 10px 0 0 0;
              font-size: 14px;
              opacity: 0.95;
            }
            .content {
              padding: 40px;
              background: white;
            }
            .section {
              margin-bottom: 30px;
              padding: 20px;
              background: #FFF5ED;
              border-radius: 8px;
              border-left: 4px solid #f46d1d;
            }
            .section-title {
              color: #f46d1d;
              font-size: 18px;
              font-weight: 600;
              margin: 0 0 15px 0;
              display: flex;
              align-items: center;
            }
            .section-title::before {
              content: "●";
              margin-right: 10px;
              font-size: 24px;
            }
            .info-row {
              display: flex;
              margin-bottom: 12px;
              padding: 8px 0;
              border-bottom: 1px solid #FFE8D6;
            }
            .info-row:last-child {
              border-bottom: none;
              margin-bottom: 0;
            }
            .info-label {
              font-weight: 600;
              color: #555;
              min-width: 180px;
              flex-shrink: 0;
            }
            .info-value {
              color: #333;
              flex: 1;
            }
            .highlight-box {
              background: linear-gradient(135deg, #f46d1d 0%, #ff9800 100%);
              color: white;
              padding: 20px;
              border-radius: 8px;
              margin: 20px 0;
              text-align: center;
            }
            .highlight-box h3 {
              margin: 0 0 10px 0;
              font-size: 20px;
            }
            .highlight-box p {
              margin: 0;
              font-size: 14px;
              opacity: 0.95;
            }
            .tags {
              display: flex;
              flex-wrap: wrap;
              gap: 8px;
              margin-top: 10px;
            }
            .tag {
              background: #f46d1d;
              color: white;
              padding: 6px 12px;
              border-radius: 20px;
              font-size: 13px;
              font-weight: 500;
            }
            .footer {
              background: #2c1810;
              color: #fff;
              padding: 20px;
              text-align: center;
              font-size: 13px;
            }
            .footer a {
              color: #ff9800;
              text-decoration: none;
            }
            .priority-badge {
              display: inline-block;
              background: #ff5722;
              color: white;
              padding: 4px 12px;
              border-radius: 4px;
              font-size: 12px;
              font-weight: 600;
              margin-left: 10px;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>🌱 MinRV Demo Request</h1>
              <p>New Carbon Removal Platform Demo Request</p>
            </div>
            
            <div class="content">
              <div class="highlight-box">
                <h3>${fullName}</h3>
                <p>${designation} at ${organizationName}</p>
              </div>

              <div class="section">
                <h2 class="section-title">Contact Information</h2>
                <div class="info-row">
                  <span class="info-label">Full Name:</span>
                  <span class="info-value">${fullName}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Email Address:</span>
                  <span class="info-value"><a href="mailto:${email}" style="color: #f46d1d; text-decoration: none;">${email}</a></span>
                </div>
                <div class="info-row">
                  <span class="info-label">Phone Number:</span>
                  <span class="info-value">${phoneNumber || 'Not provided'}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Organization:</span>
                  <span class="info-value">${organizationName}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Designation:</span>
                  <span class="info-value">${designation}</span>
                </div>
              </div>

              <div class="section">
                <h2 class="section-title">Company Details</h2>
                <div class="info-row">
                  <span class="info-label">Industry:</span>
                  <span class="info-value">${industry || 'Not specified'}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Company Size:</span>
                  <span class="info-value">${companySize || 'Not specified'}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Project Budget:</span>
                  <span class="info-value">${budget || 'Not specified'}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Expected Timeline:</span>
                  <span class="info-value">${timeline || 'Not specified'}</span>
                </div>
              </div>

              <div class="section">
                <h2 class="section-title">Demo Preferences</h2>
                <div class="info-row">
                  <span class="info-label">Preferred Date:</span>
                  <span class="info-value">${preferredDate || 'Flexible'}</span>
                </div>
                <div class="info-row">
                  <span class="info-label">Preferred Time:</span>
                  <span class="info-value">${preferredTime || 'Flexible'}</span>
                </div>
              </div>

              ${interestedFeatures ? `
              <div class="section">
                <h2 class="section-title">Interested Features</h2>
                <div class="tags">
                  ${interestedFeatures.split(',').map(feature => `<span class="tag">${feature.trim()}</span>`).join('')}
                </div>
              </div>
              ` : ''}

              ${currentChallenges ? `
              <div class="section">
                <h2 class="section-title">Current Challenges</h2>
                <div class="info-value" style="line-height: 1.8;">
                  ${currentChallenges}
                </div>
              </div>
              ` : ''}

              <div class="section">
                <h2 class="section-title">Demo Requirement</h2>
                <div class="info-value" style="line-height: 1.8;">
                  ${demoRequirement || 'General product demonstration requested'}
                </div>
              </div>
            </div>

            <div class="footer">
              <p><strong>MinRV Digital MRV</strong> - Permanent Carbon Removal Platform</p>
              <p>© ${new Date().getFullYear()} MinRV. All rights reserved.</p>
              <p><a href="mailto:${email}">Reply to this request</a></p>
            </div>
          </div>
        </body>
        </html>
      `,
    };

    // Confirmation email to client
    const clientMailOptions = {
      from: `"MinRV Team" <${process.env.SMTP_USER}>`,
      to: email,
      subject: '🌱 Thank You for Your Demo Request - MinRV Digital MRV',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <style>
            body {
              font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif;
              line-height: 1.6;
              color: #333;
              max-width: 700px;
              margin: 0 auto;
              background-color: #f5f5f5;
            }
            .container {
              background: linear-gradient(135deg, #FFF5ED 0%, #FFE8D6 50%, #FFF5ED 100%);
              padding: 0;
              border-radius: 12px;
              box-shadow: 0 4px 20px rgba(244, 109, 29, 0.15);
              overflow: hidden;
            }
            .header {
              background: linear-gradient(135deg, #f46d1d 0%, #ff9800 100%);
              color: white;
              padding: 40px 30px;
              text-align: center;
            }
            .header h1 {
              margin: 0;
              font-size: 32px;
              font-weight: 600;
            }
            .header p {
              margin: 15px 0 0 0;
              font-size: 16px;
              opacity: 0.95;
            }
            .content {
              padding: 40px;
              background: white;
            }
            .greeting {
              font-size: 20px;
              color: #f46d1d;
              margin-bottom: 20px;
              font-weight: 600;
            }
            .message {
              font-size: 15px;
              line-height: 1.8;
              color: #555;
              margin-bottom: 20px;
            }
            .highlight-box {
              background: #FFF5ED;
              border-left: 4px solid #f46d1d;
              padding: 20px;
              margin: 25px 0;
              border-radius: 4px;
            }
            .highlight-box h3 {
              margin: 0 0 15px 0;
              color: #f46d1d;
              font-size: 18px;
            }
            .highlight-box ul {
              margin: 0;
              padding-left: 20px;
            }
            .highlight-box li {
              margin: 8px 0;
              color: #555;
            }
            .cta-button {
              display: inline-block;
              background: linear-gradient(135deg, #f46d1d 0%, #ff9800 100%);
              color: white;
              padding: 15px 40px;
              text-decoration: none;
              border-radius: 8px;
              font-weight: 600;
              margin: 20px 0;
              text-align: center;
            }
            .footer {
              background: #2c1810;
              color: #fff;
              padding: 30px;
              text-align: center;
              font-size: 13px;
            }
            .footer p {
              margin: 8px 0;
            }
            .footer a {
              color: #ff9800;
              text-decoration: none;
            }
            .divider {
              height: 2px;
              background: linear-gradient(90deg, transparent, #f46d1d, transparent);
              margin: 30px 0;
            }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <h1>🌱 Thank You!</h1>
              <p>Your Demo Request Has Been Received</p>
            </div>
            
            <div class="content">
              <p class="greeting">Dear ${fullName},</p>
              
              <p class="message">
                Thank you for your interest in <strong>MinRV Digital MRV</strong> - our revolutionary carbon removal platform. 
                We're excited about the opportunity to demonstrate how our solution can help ${organizationName} achieve 
                measurable, verifiable carbon removal outcomes.
              </p>

              <div class="highlight-box">
                <h3>🎯 What Happens Next?</h3>
                <ul>
                  <li><strong>Review:</strong> Our team is reviewing your demo request</li>
                  <li><strong>Contact:</strong> We'll reach out within 24-48 hours</li>
                  <li><strong>Schedule:</strong> We'll coordinate a convenient time for your personalized demo</li>
                  <li><strong>Prepare:</strong> We'll tailor the demo to address your specific requirements</li>
                </ul>
              </div>

              <div class="divider"></div>

              <p class="message">
                <strong>Your Request Summary:</strong><br>
                📧 Email: ${email}<br>
                🏢 Organization: ${organizationName}<br>
                💼 Designation: ${designation}<br>
                ${preferredDate ? `📅 Preferred Date: ${preferredDate}<br>` : ''}
                ${preferredTime ? `⏰ Preferred Time: ${preferredTime}<br>` : ''}
              </p>

              <div class="highlight-box">
                <h3>🌍 Why MinRV?</h3>
                <ul>
                  <li><strong>Digital MRV:</strong> Real-time monitoring, reporting & verification</li>
                  <li><strong>Permanent Removal:</strong> Focus on lasting carbon capture solutions</li>
                  <li><strong>AI-Powered:</strong> Intelligent data validation and quality analysis</li>
                  <li><strong>Compliance Ready:</strong> Built for international carbon credit standards</li>
                </ul>
              </div>

              <p class="message">
                In the meantime, feel free to explore our website or reach out if you have any questions.
              </p>

              <p class="message">
                <strong>Looking forward to connecting with you!</strong>
              </p>

              <p class="message">
                Best regards,<br>
                <strong style="color: #f46d1d;">The MinRV Team</strong><br>
                Reversing Climate Damage, One Ton at a Time
              </p>
            </div>

            <div class="footer">
              <p><strong>MinRV Digital MRV</strong></p>
              <p>Permanent Carbon Removal Platform</p>
              <p style="margin-top: 15px;">
                <a href="mailto:mohammed@4401.earth">mohammed@4401.earth</a>
              </p>
              <p style="opacity: 0.7; margin-top: 15px;">
                © ${new Date().getFullYear()} MinRV. All rights reserved.
              </p>
            </div>
          </div>
        </body>
        </html>
      `,
    };

    // Send both emails
    await transporter.sendMail(adminMailOptions);
    await transporter.sendMail(clientMailOptions);

    return {
      success: true,
      message: 'Demo request emails sent successfully',
    };
  } catch (error) {
    console.error('Error sending demo request email:', error);
    throw new Error('Failed to send demo request email');
  }
};

export default {
  sendDemoRequestEmail,
};

