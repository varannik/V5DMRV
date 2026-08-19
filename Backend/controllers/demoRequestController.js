import { sendDemoRequestEmail } from '../service/emailService.js';
import logger from '../logger.js';
import pool from '../config/db.js';

export const submitDemoRequest = async (req, res) => {
  try {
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
    } = req.body;

    // Validate required fields
    if (!fullName || !email || !organizationName || !designation) {
      return res.status(400).json({
        success: false,
        message: 'Please provide all required fields: fullName, email, organizationName, and designation',
      });
    }

    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: 'Please provide a valid email address',
      });
    }

    // Store demo request in database
    const insertQuery = `
      INSERT INTO demo_requests (
        full_name, 
        email, 
        organization_name, 
        designation, 
        phone_number,
        company_size,
        industry,
        demo_requirement,
        preferred_date,
        preferred_time,
        interested_features,
        current_challenges,
        budget,
        timeline,
        created_at,
        status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, NOW(), 'pending')
      RETURNING id
    `;

    const result = await pool.query(insertQuery, [
      fullName,
      email,
      organizationName,
      designation,
      phoneNumber || null,
      companySize || null,
      industry || null,
      demoRequirement || null,
      preferredDate || null,
      preferredTime || null,
      interestedFeatures || null,
      currentChallenges || null,
      budget || null,
      timeline || null,
    ]);

    logger.info('Demo request stored in database', {
      requestId: result.rows[0].id,
      email,
      organization: organizationName,
    });

    // Send email notifications
    await sendDemoRequestEmail(req.body);

    logger.info('Demo request email sent successfully', {
      requestId: result.rows[0].id,
      email,
      organization: organizationName,
    });

    res.status(200).json({
      success: true,
      message: 'Demo request submitted successfully! We will contact you within 24-48 hours.',
      requestId: result.rows[0].id,
    });
  } catch (error) {
    logger.error('Error submitting demo request:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to submit demo request. Please try again later.',
      error: error.message,
    });
  }
};

// Get all demo requests (admin only)
export const getAllDemoRequests = async (req, res) => {
  try {
    const query = `
      SELECT * FROM demo_requests 
      ORDER BY created_at DESC
    `;
    
    const result = await pool.query(query);

    res.status(200).json({
      success: true,
      count: result.rows.length,
      data: result.rows,
    });
  } catch (error) {
    logger.error('Error fetching demo requests:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch demo requests',
      error: error.message,
    });
  }
};

// Update demo request status (admin only)
export const updateDemoRequestStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const query = `
      UPDATE demo_requests 
      SET status = $1, admin_notes = $2, updated_at = NOW()
      WHERE id = $3
      RETURNING *
    `;

    const result = await pool.query(query, [status, notes || null, id]);

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Demo request not found',
      });
    }

    logger.info('Demo request status updated', {
      requestId: id,
      status,
    });

    res.status(200).json({
      success: true,
      message: 'Demo request status updated successfully',
      data: result.rows[0],
    });
  } catch (error) {
    logger.error('Error updating demo request status:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update demo request status',
      error: error.message,
    });
  }
};

export default {
  submitDemoRequest,
  getAllDemoRequests,
  updateDemoRequestStatus,
};

