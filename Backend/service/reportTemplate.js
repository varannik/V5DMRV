import { getReportDates } from "../utils/dateUtils.js";

const { reportDate, reportingPeriod } = getReportDates();

// Function to create report data with username
export function createReportData(practitioner) {
    return {
        practitioner: practitioner || "Unknown User",
        projectName: "https://registry.puro.com/project/prj_1HHYZFVGW1S044ZY",
        reportDate,
        reportingPeriod,
        projectBoundaryConfirmation: "Yes",
        wasteSequestered: "3,759.7 US tons",
        grossCO2Removed: "1,118.8 metric tons",
        emissions: {
            energyConsumption: "9.4 tons",
            transportation: "34.59 tons",
            dieselConsumption: "0.23 tons",
            embeddedCarbon: "1.47 tons",
            labSampling: ".00019 tons"
        },
        totalEmissions: "45.72 tons",
        netCO2Removed: "1073.09 net tons"
    };
}

export function generateHTML(reportData) {
    return `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>GHG Statement Report</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: Arial, sans-serif;
            font-size: 11pt;
            line-height: 1.4;
            color: #000;
            background: white;
            padding: 40px;
        }
        
        .header {
            text-align: center;
            margin-bottom: 30px;
            font-size: 18pt;
            font-weight: bold;
        }
        
        .section {
            margin-bottom: 25px;
        }
        
        .section-title {
            font-weight: bold;
            font-size: 12pt;
            margin-bottom: 10px;
        }
        
        .requirements {
            margin-bottom: 15px;
        }
        
        .requirements ul {
            padding-left: 20px;
            margin: 10px 0;
        }
        
        .requirements li {
            margin-bottom: 5px;
        }
        
        .info-table {
            width: 100%;
            border-collapse: collapse;
            margin: 15px 0;
        }
        
        .info-table td {
            padding: 8px;
            border: 1px solid #ccc;
            vertical-align: top;
        }
        
        .info-table .label {
            font-weight: bold;
            background-color: #f5f5f5;
            width: 40%;
        }
        
        .methodology-note {
            font-style: italic;
            background-color: #f9f9f9;
            padding: 10px;
            border-left: 3px solid #ccc;
            margin: 15px 0;
        }
        
        .results-section {
            margin-top: 20px;
        }
        
        .results-text {
            margin-bottom: 15px;
            text-align: justify;
        }
        
        .emissions-list {
            margin: 15px 0;
            padding-left: 20px;
        }
        
        .emissions-list li {
            margin-bottom: 5px;
        }
        
        .total-emissions {
            font-weight: bold;
            margin: 10px 0;
        }
        
        .net-result {
            font-weight: bold;
            margin-top: 15px;
            font-size: 12pt;
        }
        
        .final-note {
            font-style: italic;
            margin-top: 20px;
        }
        
        /* Print optimization */
        @media print {
            body {
                padding: 20px;
            }
            .section {
                page-break-inside: avoid;
            }
        }
    </style>
</head>
<body>
    <div class="header">
        GHG Statement Report
    </div>

    <div class="section">
        <div class="requirements">
            <p><strong>Information requirements for verification are as follows:</strong></p>
            <ul>
                <li>GHG Statement Report (this document) containing information relating to the GHG Statement</li>
                <li>GHG Statement calculations (provided separately)</li>
                <li>Supporting information including copies of raw data used</li>
            </ul>
            <p>An appropriate level of information should be provided with a clearly referenced and transparent audit trail of decision making, assumptions, explanations, such that a verifier can trace all inputs, outputs and decision making. All data sources and assumptions must be clearly referenced, transparent and traceable.</p>
            <p>After this document has been completed for the first time, it may be acceptable to refer back to relevant sections for subsequent Reporting Periods, for example if there have been no changes to the GHG Assessment scope, data collection methodology, calculation methodology or assumptions.</p>
            <p>There is no word limit for answers in sections below.</p>
        </div>
    </div>

    <div class="section">
        <div class="section-title">General Information</div>
        
        <table class="info-table">
            <tr>
                <td class="label">Name of practitioner who prepared the GHG Statement, and relevant competencies. This should include an overview of relevant qualifications and experience undertaking GHG assessments.</td>
                <td>${reportData.practitioner}</td>
            </tr>
            <tr>
                <td class="label">Name of Project / link to Project page on Isometric Registry</td>
                <td>${reportData.projectName}</td>
            </tr>
            <tr>
                <td class="label">Date of report</td>
                <td>${reportData.reportDate}</td>
            </tr>
            <tr>
                <td class="label">Please specify the Reporting Period this GHG Statement has been prepared for (the Reporting Period describes the time period over which the carbon removal activity assessed in the GHG Statement occurred)</td>
                <td>${reportData.reportingPeriod}</td>
            </tr>
            <tr>
                <td class="label">Relevant project information if not included in PDD</td>
                <td></td>
            </tr>
            <tr>
                <td class="label">Details and links to any supporting documentation</td>
                <td></td>
            </tr>
            <tr>
                <td class="label">Please confirm that the GHG Statement has been undertaken in accordance with the information provided in the project boundary section of the PDD. Provide any additional information relating to the GHG Statement project boundary here.</td>
                <td>${reportData.projectBoundaryConfirmation}</td>
            </tr>
        </table>
    </div>

    <div class="section">
        <div class="section-title">GHG Statement Methodology - Data</div>
        <p>Provide information on the GHG Statement approach and methodology in relation to data collection.</p>
        <p>This should include the following information as a minimum:</p>
        <ul>
            <li>Data collection procedures - how data was requested and gathered, who supplied each data point, the format data was received in, and the date data points were received</li>
            <li>How data quality was assessed and how the data hierarchy was followed in terms of using measured, calculated and estimated data. Evidence and justification should be provided in any cases where measured data was not used</li>
            <li>Details of data validation processes followed, including treatment of missing data</li>
        </ul>
        <p>Evidence of all raw data that informed the assessment (including data that informed any assumptions) must be appended to the PDD, or linked within the GHG Statement.</p>
        
        <div class="methodology-note">
            <strong>Please reference original GHG Statement. Nothing has changed from last report.</strong>
        </div>
    </div>

    <div class="section">
        <div class="section-title">GHG Statement Methodology - Calculations</div>
        <p>Provide information on the GHG Statement approach and methodology in relation to calculations.</p>
        <p>This should include the following information as a minimum:</p>
        <ul>
            <li>General description of the methodology, criteria and procedures used as a basis for the assessment, including reference to any documentation (including Isometric protocols and modules), guidance, industry standards and best practice that were followed</li>
            <li>Information on calculation procedures followed</li>
            <li>Information on any tools used as part of the assessment</li>
            <li>Procedure for selecting emission factors including how age (age of data, and the period over which they have been collected), geography (the region or country from where the data have originated), technology (whether the data are specific to a particular technology or mix of many), methodology (the approach applied to gather or calculate the data) and competency (proficiency of entity that developed the data) were considered.</li>
            <li>Assumptions and limitations - provide full transparency in terms of value-choices, rationales and expert judgements</li>
            <li>Details of a sensitivity analysis, how parameters were assessed and evidence behind choices</li>
            <li>Details of uncertainty analysis</li>
            <li>Details of any uncertainty adjustments (e.g. %) applied in instances of high uncertainty</li>
        </ul>
        
        <div class="methodology-note">
            <strong>Please reference original GHG Statement. Nothing has changed from last report.</strong>
        </div>
    </div>

    <div class="section">
        <div class="section-title">GHG Statement Results</div>
        <p>The following information should be provided in this section:</p>
        <ul>
            <li>Baseline results reported in t CO₂e for the Reporting Period</li>
            <li>Net CO₂e removals results reported in t CO₂e for the Reporting Period. These must be aggregated and also broken down into GHG SSRs</li>
            <li>If it has not already been covered in the 'Uncertainty assessment' section of the PDD, provide outcomes of sensitivity and uncertainty analyses including a statement of how uncertainty affects the results and how it has been addressed to minimize misrepresentation</li>
            <li>A statement of how the assumptions and choices made in the assessment are conservative</li>
        </ul>
        <p>The GHG Statement calculations must be provided separately, including all raw data and evidence. The GHG Statement calculations must be clearly referenced with a transparent audit trail of evidence, decision making, assumptions, explanations.</p>
        
        <div class="results-section">
            <div class="results-text">
                Vaulted geologically sequestered ${reportData.wasteSequestered} of waste during this audit period, the equivalent of ${reportData.grossCO2Removed} of gross CO₂ permanently removed from the atmosphere.
            </div>
            
            <div class="results-text">
                Associated with this activity, a number of emissions occurred, including:
            </div>
            
            <ul class="emissions-list">
                <li>${reportData.emissions.energyConsumption} of CO₂ emissions from energy consumption on site (processing & injection)</li>
                <li>${reportData.emissions.transportation} of CO₂ emissions from transportation to facility</li>
                <li>${reportData.emissions.dieselConsumption} of CO₂ emissions from diesel consumption on site</li>
                <li>${reportData.emissions.embeddedCarbon} of CO₂ emissions from embedded carbon</li>
                <li>${reportData.emissions.labSampling} of CO₂ emissions from lab sampling</li>
            </ul>
            
            <div class="total-emissions">
                Together, a total of ${reportData.totalEmissions} of CO₂e we're emitted due to the carbon removal activities.
            </div>
            
            <div class="net-result">
                This resulted in a total of ${reportData.netCO2Removed} of CO₂e removed from the atmosphere.
            </div>
            
            <div class="final-note">
                Please reference original GHG Statement for summary of assumptions and choices made. Nothing in the calculation has changed from last report.
            </div>
        </div>
    </div>
</body>
</html>
`;
}