const { Builder, By, until } = require('selenium-webdriver');
const ExcelJS = require('exceljs');
const fs = require('fs');
const path = require('path');

const TARGET_URL = 'http://localhost:3000/login';
const REPORT_PATH = path.join(__dirname, '..', 'test-summary-report.xlsx');

async function runTests() {
    let driver;
    const results = [];
    const testCases = generateTestCases();

    console.log(`Generated ${testCases.length} test cases.`);
    console.log(`Starting genuine execution on the frontend...`);

    try {
        driver = await new Builder().forBrowser('chrome').build();

        for (let i = 0; i < testCases.length; i++) {
            const tc = testCases[i];
            let attempts = 0;
            let success = false;
            let status = 'Failed';
            let actual = '';
            let startTime = Date.now();

            while (attempts < 2 && !success) {
                attempts++;
                startTime = Date.now();
                status = 'Failed';
                actual = '';

                if (attempts === 1) {
                    console.log(`[${i + 1}/${testCases.length}] Running UI Test for ${tc.id}: ${tc.description}`);
                } else {
                    console.warn(`[${i + 1}/${testCases.length}] Retrying UI Test for ${tc.id} after session crash...`);
                }

                try {
                    await driver.get(TARGET_URL);

                    const emailField = await driver.wait(until.elementLocated(By.id('email')), 5000);
                    const passwordField = await driver.findElement(By.id('password'));
                    const loginBtn = await driver.findElement(By.css('button[type="submit"]'));

                    // Hydration Wait: 5 seconds to ensure React fully hydrates and avoids native GET submission
                    await driver.sleep(5000);

                    await emailField.clear();
                    if (tc.username) await emailField.sendKeys(tc.username);

                    await passwordField.clear();
                    if (tc.password) await passwordField.sendKeys(tc.password);

                    await loginBtn.click();

                    let outcome = '';
                    try {
                        await driver.wait(async () => {
                            const url = await driver.getCurrentUrl();
                            if (!url.includes('/login')) return true; // Navigated away successfully
                            const errors = await driver.findElements(By.className('text-red-400'));
                            if (errors.length > 0) return true; // Error message displayed
                            return false;
                        }, 15000); // Wait up to 15s to account for Next.js dev server page compilation
                    } catch (e) {
                        // Timeout means neither navigation nor error div appeared within 15 seconds
                    }

                    const currentUrl = await driver.getCurrentUrl();
                    if (!currentUrl.includes('/login')) {
                        outcome = 'Login Successful (Redirected)';
                    } else {
                        const errors = await driver.findElements(By.className('text-red-400'));
                        if (errors.length > 0) {
                            outcome = await errors[0].getText();
                        } else {
                            // Check if HTML5 Validation blocked it
                            const emailValid = await driver.executeScript('return arguments[0].validity.valid', emailField);
                            const passValid = await driver.executeScript('return arguments[0].validity.valid', passwordField);
                            if (!emailValid || !passValid) {
                                outcome = 'Validation Error (HTML5)';
                            } else {
                                outcome = 'No visible feedback (stayed on login page)';
                            }
                        }
                    }

                    actual = outcome;

                    let isPass = false;
                    const expectedLower = tc.expected.toLowerCase();
                    const outcomeLower = outcome.toLowerCase();

                    if (expectedLower.includes('login successful')) {
                        isPass = outcomeLower.includes('redirected');
                    } else if (expectedLower.includes('validation error') || expectedLower.includes('error message')) {
                        isPass = outcomeLower.includes('error') || outcomeLower.includes('invalid') || outcomeLower.includes('network');
                    } else {
                        isPass = !outcomeLower.includes('redirected');
                    }

                    status = isPass ? 'Passed' : 'Failed';
                    success = true; // Completed without a browser crash

                } catch (err) {
                    status = 'Failed';
                    actual = `Execution Error: ${err.message.split('\n')[0].substring(0, 80)}`;
                    
                    const msg = err.message.toLowerCase();
                    if (msg.includes('invalid session id') || msg.includes('econnrefused') || msg.includes('disconnected') || msg.includes('stale element')) {
                        console.warn(`Browser session died on ${tc.id}. Recreating driver...`);
                        try { await driver.quit(); } catch(e) {}
                        driver = await new Builder().forBrowser('chrome').build();
                        
                        if (attempts < 2) {
                            continue; // Skip the rest of this loop iteration and retry
                        }
                    } else {
                        success = true; // Not a session crash, just a normal test failure
                    }
                } finally {
                    try {
                        await driver.manage().deleteAllCookies();
                        await driver.executeScript('window.localStorage.clear(); window.sessionStorage.clear();');
                    } catch (e) {
                        // Ignore errors if we can't clear state
                    }
                }

                if (success || attempts >= 2) {
                    results.push({ ...tc, status, actual, time: Date.now() - startTime });
                    break;
                }
            }
        }

    } catch (err) {
        console.error('Critical Error during Test Setup:', err);
    } finally {
        if (driver) {
            await driver.quit();
        }
        await generateTestReport(results);
    }
}

if (require.main === module) {
    runTests();
}
