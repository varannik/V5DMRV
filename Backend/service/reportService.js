import puppeteer from 'puppeteer';
import fs from 'fs';
import path, { join } from 'path';
import { fileURLToPath } from 'url';
import { generateHTML, createReportData } from './reportTemplate.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export async function generatePDF(practitioner) {
    try {
        console.log('Starting PDF generation...');
        console.log('Practitioner:', practitioner);

        const outputDir = join(__dirname, 'output');
        if (!fs.existsSync(outputDir)) {
            fs.mkdirSync(outputDir, { recursive: true });
        }

        // Create report data with the practitioner name
        const reportData = createReportData(practitioner);
        const htmlTemplate = generateHTML(reportData);

        const browser = await puppeteer.launch({
            headless: 'new',
            args: ['--no-sandbox', '--disable-setuid-sandbox']
        });

        const page = await browser.newPage();

        await page.setContent(htmlTemplate, {
            waitUntil: 'networkidle0'
        });

        const timestamp = new Date().toISOString().slice(0, 10);
        const filename = `GHG_Report_${timestamp}.pdf`;
        const outputPath = join(outputDir, filename);

        await page.pdf({
            path: outputPath,
            format: 'A4',
            printBackground: false,
            margin: {
                top: '25mm',
                right: '20mm',
                bottom: '25mm',
                left: '20mm'
            },
            displayHeaderFooter: false
        });

        await browser.close();

        console.log('✓ PDF generated successfully!');
        console.log(`  File: ${outputPath}`);
        console.log(`  Report Period: ${reportData.reportingPeriod}`);
        console.log(`  Practitioner: ${practitioner}`);

        return outputPath;

    } catch (error) {
        console.error('✗ PDF generation failed:', error);
        throw error;
    }
}