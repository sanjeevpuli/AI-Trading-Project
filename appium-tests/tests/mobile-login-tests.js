const { remote } = require('webdriverio');
const ExcelJS = require('exceljs');
const path = require('path');
const fs = require('fs');

const REPORT_PATH = path.join(__dirname, '..', 'appium-test-summary-report.xlsx');

// Configuration for Appium Android testing
const APPIUM_OPTIONS = {
    path: '/',
    port: 4723,
    capabilities: {
        platformName: 'Android',
        'appium:automationName': 'Flutter',
        // Update this path to your actual Flutter APK location
        'appium:app': path.resolve(__dirname, '../../mobile/build/app/outputs/flutter-apk/app-debug.apk'),
        'appium:autoGrantPermissions': true,
        'appium:noReset': false
    }
};

function generateTestCases() {
    const testCases = [];
    
    // 1. Basic / Known Cases
    testCases.push({ id: 'TC001', category: 'Basic', description: 'Valid username and valid password', username: 'sanjoo0909@gmail.com', password: '12345678', expected: 'Login Successful' });
    testCases.push({ id: 'TC002', category: 'Basic', description: 'Invalid username and valid password', username: 'invaliduser', password: 'Password123!', expected: 'Error Message' });
    testCases.push({ id: 'TC003', category: 'Basic', description: 'Valid username and invalid password', username: 'testuser', password: 'wrongpassword', expected: 'Error Message' });
    testCases.push({ id: 'TC004', category: 'Basic', description: 'Empty username', username: '', password: 'Password123!', expected: 'Validation Error' });
    testCases.push({ id: 'TC005', category: 'Basic', description: 'Empty password', username: 'testuser', password: '', expected: 'Validation Error' });

    // 2. Generate remaining variations to reach 300 test cases
    for (let i = 6; i <= 300; i++) {
        const testType = i % 5;
        let desc, user, pass, exp, cat;

        switch (testType) {
            case 0:
                cat = 'Security - SQL Injection';
                desc = `SQL Injection in username variation ${i}`;
                user = `' OR 1=1 -- - ${i}`;
                pass = 'anypass';
                exp = 'Error Message';
                break;
            case 1:
                cat = 'Security - XSS';
                desc = `XSS in username variation ${i}`;
                user = `<script>alert(${i})</script>`;
                pass = 'anypass';
                exp = 'Error Message';
                break;
            case 2:
                cat = 'Boundary - Long Strings';
                desc = `Long username variation ${i}`;
                user = 'u'.repeat(50) + i;
                pass = 'anypass';
                exp = 'Validation Error or Error Message';
                break;
            case 3:
                cat = 'Character Set';
                desc = `Special characters in password variation ${i}`;
                user = `user${i}@example.com`;
                pass = `pass!@#$%^&*()_+${i}`;
                exp = 'Error Message';
                break;
            case 4:
                cat = 'Whitespace';
                desc = `Leading and trailing spaces variation ${i}`;
                user = `  user${i}@example.com  `;
                pass = ` pass${i} `;
                exp = 'Error Message';
                break;
        }

        testCases.push({
            id: `TC${i.toString().padStart(3, '0')}`,
            category: cat,
            description: desc,
            username: user,
            password: pass,
            expected: exp
        });
    }

    return testCases;
}

async function generateTestReport(results) {
    const workbook = new ExcelJS.Workbook();

    const summarySheet = workbook.addWorksheet('Summary');
    summarySheet.columns = [
        { header: 'Total Tests', key: 'total', width: 15 },
        { header: 'Passed', key: 'passed', width: 15 },
        { header: 'Failed', key: 'failed', width: 15 },
        { header: 'Skipped', key: 'skipped', width: 20 },
        { header: 'Execution Date', key: 'date', width: 25 },
    ];
    summarySheet.getRow(1).font = { bold: true };
    
    const passed = results.filter(r => r.status === 'Passed').length;
    const failed = results.filter(r => r.status === 'Failed').length;
    const skipped = results.filter(r => r.status === 'Skipped').length;
    
    summarySheet.addRow({
        total: results.length,
        passed: passed,
        failed: failed,
        skipped: skipped,
        date: new Date().toISOString()
    });

    const detailsSheet = workbook.addWorksheet('Test Details');
    detailsSheet.columns = [
        { header: 'Test ID', key: 'id', width: 10 },
        { header: 'Category', key: 'category', width: 25 },
        { header: 'Test Case Description', key: 'description', width: 50 },
        { header: 'Username', key: 'username', width: 25 },
        { header: 'Password', key: 'password', width: 20 },
        { header: 'Expected Result', key: 'expected', width: 35 },
        { header: 'Actual Result', key: 'actual', width: 35 },
        { header: 'Status', key: 'status', width: 15 },
        { header: 'Execution Time (ms)', key: 'time', width: 20 },
    ];
    detailsSheet.getRow(1).font = { bold: true };

    results.forEach(result => {
        const row = detailsSheet.addRow(result);
        const statusCell = row.getCell('status');
        if (result.status === 'Passed') {
            statusCell.font = { color: { argb: 'FF008000' }, bold: true };
        } else if (result.status === 'Failed') {
            statusCell.font = { color: { argb: 'FFFF0000' }, bold: true };
        } else {
            statusCell.font = { color: { argb: 'FF808080' }, bold: true };
        }
    });

    try {
        await workbook.xlsx.writeFile(REPORT_PATH);
        console.log(`\n✅ Excel report successfully generated at: ${REPORT_PATH}`);
    } catch (e) {
        console.error('Failed to write Excel report', e);
    }
}

async function runTests() {
    let driver;
    const { byValueKey, byText } = await import('appium-flutter-finder');
    const results = [];
    const testCases = generateTestCases();

    console.log(`Generated ${testCases.length} mobile test cases.`);
    console.log(`Starting Appium execution on the Android frontend...`);

    let isAppiumAvailable = true;

    try {
        // Try to connect to Appium Server
        driver = await remote(APPIUM_OPTIONS);
        console.log("Successfully connected to Appium server!");
    } catch (err) {
        console.error('\n❌ Could not connect to Appium server. Ensure Appium is running on localhost:4723');
        console.warn('Will generate the test matrix with Skipped status.\n');
        isAppiumAvailable = false;
    }
    // 1. Run TC001 first
    const tc001 = testCases[0];
    let status001 = 'Skipped';
    let actual001 = 'Appium server unreachable';
    let startTime001 = Date.now();
    let wasLogged = false;

    if (isAppiumAvailable && driver) {
        console.log(`Running Appium Test for TC001: ${tc001.description}`);
        try {
            const emailFinder = byValueKey('login_email_input');
            await driver.execute('flutter:waitFor', emailFinder, 15000);
            
            const passwordFinder = byValueKey('login_password_input');
            const loginBtnFinder = byValueKey('login_submit_btn');

            await driver.execute('flutter:clickElement', emailFinder, { timeout: 5000 });
            if (tc001.username) {
                await driver.execute('flutter:enterText', tc001.username);
            }

            await driver.execute('flutter:clickElement', passwordFinder, { timeout: 5000 });
            if (tc001.password) {
                await driver.execute('flutter:enterText', tc001.password);
            }

            await driver.execute('flutter:clickElement', loginBtnFinder, { timeout: 5000 });
            await new Promise(resolve => setTimeout(resolve, 4000));

            let navigatedToDashboard = false;
            try {
                const dashboardFinder = byText('Trading Dashboard');
                await driver.execute('flutter:waitFor', dashboardFinder, 5000);
                navigatedToDashboard = true;
            } catch (e) {}

            if (navigatedToDashboard) {
                actual001 = 'Login Successful (Navigated to Dashboard)';
                status001 = 'Passed';
                wasLogged = true;
            } else {
                actual001 = 'Did not navigate to dashboard';
                status001 = 'Failed';
            }
        } catch (err) {
            status001 = 'Failed';
            actual001 = `Execution Error: ${err.message.split('\n')[0].substring(0, 100)}`;
        }
    }

    results.push({ ...tc001, status: status001, actual: actual001, time: Date.now() - startTime001 });
    console.log(`TC001 completed with status: ${status001}. Reason: ${actual001}`);

    // 2. If TC001 genuinely PASSES, proceed to execute remaining 299 test cases
    if (status001 === 'Passed') {
        console.log(`\nTC001 genuinely PASSED. Proceeding to execute all 300 Appium E2E test cases...`);
        
        for (let i = 1; i < testCases.length; i++) {
            const tc = testCases[i];
            let status = 'Skipped';
            let actual = 'Appium server unreachable';
            let startTime = Date.now();

            if (isAppiumAvailable && driver) {
                console.log(`[${i + 1}/${testCases.length}] Running Appium Test for ${tc.id}: ${tc.description}`);

                try {
                    // Relaunch the app only if we successfully logged in on the previous test
                    if (wasLogged) {
                        try {
                            console.log("Recreating Appium session to reset login state...");
                            await driver.deleteSession();
                            await new Promise(resolve => setTimeout(resolve, 2500));
                            driver = await remote(APPIUM_OPTIONS);
                            console.log("Appium session recreated successfully!");
                        } catch (restartErr) {
                            console.error("Failed to recreate session:", restartErr);
                        }
                        wasLogged = false;
                    }

                    const emailFinder = byValueKey('login_email_input');
                    await driver.execute('flutter:waitFor', emailFinder, 15000);
                    
                    const passwordFinder = byValueKey('login_password_input');
                    const loginBtnFinder = byValueKey('login_submit_btn');

                    await driver.execute('flutter:clickElement', emailFinder, { timeout: 5000 });
                    // Explicitly pass empty string if undefined/empty to clear any leftover value
                    await driver.execute('flutter:enterText', tc.username || '');

                    await driver.execute('flutter:clickElement', passwordFinder, { timeout: 5000 });
                    await driver.execute('flutter:enterText', tc.password || '');

                    await driver.execute('flutter:clickElement', loginBtnFinder, { timeout: 5000 });
                    await new Promise(resolve => setTimeout(resolve, 1000));

                    let navigatedToDashboard = false;
                    let onLoginScreen = false;

                    try {
                        // Check if we are still on the login page (this will succeed instantly if we are)
                        await driver.execute('flutter:waitFor', emailFinder, 500);
                        onLoginScreen = true;
                    } catch (e) {
                        // Not on login page
                    }

                    if (!onLoginScreen) {
                        // Check if we navigated to the dashboard
                        try {
                            const dashboardFinder = byText('Trading Dashboard');
                            await driver.execute('flutter:waitFor', dashboardFinder, 5000);
                            navigatedToDashboard = true;
                        } catch (e) {}
                    }

                    if (navigatedToDashboard) {
                        actual = 'Login Successful (Navigated to Dashboard)';
                        wasLogged = true;
                    } else if (onLoginScreen) {
                        actual = 'Error Message Displayed (Stayed on Login Page)';
                    } else {
                        actual = 'Unknown State (Not Dashboard, Not Login)';
                    }

                    const expectedLower = tc.expected.toLowerCase();
                    if (expectedLower.includes('login successful')) {
                        status = navigatedToDashboard ? 'Passed' : 'Failed';
                    } else {
                        status = (!navigatedToDashboard) ? 'Passed' : 'Failed';
                    }

                } catch (err) {
                    status = 'Failed';
                    actual = `Execution Error: ${err.message.split('\n')[0].substring(0, 100)}`;
                }
            }

            results.push({ ...tc, status, actual, time: Date.now() - startTime });
        }
    } else {
        console.log(`\nTC001 FAILED. Skipping remaining 299 test cases.`);
        for (let i = 1; i < testCases.length; i++) {
            results.push({ ...testCases[i], status: 'Skipped', actual: 'TC001 did not pass', time: 0 });
        }
    }

    if (driver) {
        await driver.deleteSession();
    }
    
    // Always generate the excel sheet at the end
    await generateTestReport(results);
}

if (require.main === module) {
    runTests();
}
