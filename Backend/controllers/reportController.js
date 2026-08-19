import { generatePDF } from '../service/reportService.js';

export async function generateReport(req, res) {
    try {
        let practitioner = req.fullName || req.username;
        
        // If still no practitioner name, try to extract from email
        if (!practitioner && req.email) {
            const emailPrefix = req.email.split('@')[0]; // "hemas24"
            
            // Remove numbers and special characters, capitalize
            practitioner = emailPrefix
                .replace(/[0-9._-]/g, '') // Remove numbers and separators
                .trim();
            
            // Capitalize first letter
            if (practitioner.length > 0) {
                practitioner = practitioner.charAt(0).toUpperCase() + practitioner.slice(1);
            }
            
            // If we end up with nothing, use the email
            if (!practitioner || practitioner.length === 0) {
                practitioner = req.email;
            }
        }
        
        practitioner = practitioner || "Unknown User";
        
        console.log('Email:', req.email);
        console.log('Extracted practitioner:', practitioner);
        
        const filePath = await generatePDF(practitioner);
        
        res.download(filePath, 'GHG_Statement_Report.pdf');
    } catch (error) {
        console.error('Error in controller:', error);
        res.status(500).json({ 
            message: 'Failed to generate report', 
            error: error.message 
        });
    }
}