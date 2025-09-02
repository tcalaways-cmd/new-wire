import React, { useState } from 'react';
import { fixCustomerIdGrouping, validateCustomerData } from './fix_customer_id_display';

function CustomerDataFix() {
  const [isRunning, setIsRunning] = useState(false);
  const [results, setResults] = useState(null);
  const [validationResults, setValidationResults] = useState(null);

  const handleFixCustomerData = async () => {
    if (!window.confirm('This will fix customer ID grouping issues. Continue?')) {
      return;
    }

    setIsRunning(true);
    setResults(null);
    
    try {
      const result = await fixCustomerIdGrouping();
      setResults(result);
      
      if (result.success) {
        alert(`Successfully fixed ${result.fixedCount} duplicate customers!`);
      } else {
        alert(`Error: ${result.error}`);
      }
    } catch (error) {
      setResults({ success: false, error: error.message });
      alert(`Error: ${error.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  const handleValidateData = async () => {
    setIsRunning(true);
    setValidationResults(null);
    
    try {
      const result = await validateCustomerData();
      setValidationResults(result);
      
      if (result.success) {
        console.log('Validation results:', result.issues);
        alert(`Found ${result.issues.length} data issues. Check console for details.`);
      } else {
        alert(`Error: ${result.error}`);
      }
    } catch (error) {
      setValidationResults({ success: false, error: error.message });
      alert(`Error: ${error.message}`);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-2xl font-semibold text-gray-800 mb-4">Customer Data Fix Tools</h2>
        
        <div className="space-y-4">
          <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
            <h3 className="text-lg font-medium text-yellow-800 mb-2">Fix Customer ID Grouping</h3>
            <p className="text-yellow-700 text-sm mb-4">
              This tool will identify and fix customers that appear as duplicates due to inconsistent 
              customer names or phone numbers. It will standardize the customer information based on 
              the most common values.
            </p>
            <button
              onClick={handleFixCustomerData}
              disabled={isRunning}
              className={`px-4 py-2 rounded-md shadow-sm text-white font-medium ${
                isRunning 
                  ? 'bg-gray-400 cursor-not-allowed' 
                  : 'bg-yellow-600 hover:bg-yellow-700'
              }`}
            >
              {isRunning ? 'Fixing...' : 'Fix Customer Data'}
            </button>
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
            <h3 className="text-lg font-medium text-blue-800 mb-2">Validate Customer Data</h3>
            <p className="text-blue-700 text-sm mb-4">
              This tool will check your customer data for issues like multiple names per customer, 
              multiple phone numbers per customer, or missing customer IDs.
            </p>
            <button
              onClick={handleValidateData}
              disabled={isRunning}
              className={`px-4 py-2 rounded-md shadow-sm text-white font-medium ${
                isRunning 
                  ? 'bg-gray-400 cursor-not-allowed' 
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {isRunning ? 'Validating...' : 'Validate Data'}
            </button>
          </div>
        </div>

        {results && (
          <div className="mt-6 bg-gray-50 border border-gray-200 rounded-lg p-4">
            <h3 className="text-lg font-medium text-gray-800 mb-2">Fix Results</h3>
            <div className="text-sm text-gray-700">
              {results.success ? (
                <div>
                  <p className="text-green-600">✅ Success!</p>
                  <p>Fixed {results.fixedCount} duplicate customers</p>
                  <p>Found {results.duplicates} potential duplicates</p>
                </div>
              ) : (
                <div>
                  <p className="text-red-600">❌ Error</p>
                  <p>{results.error}</p>
                </div>
              )}
            </div>
          </div>
        )}

        {validationResults && (
          <div className="mt-6 bg-gray-50 border border-gray-200 rounded-lg p-4">
            <h3 className="text-lg font-medium text-gray-800 mb-2">Validation Results</h3>
            <div className="text-sm text-gray-700">
              {validationResults.success ? (
                <div>
                  <p className="text-blue-600">📊 Validation Complete</p>
                  <p>Found {validationResults.issues.length} data issues</p>
                  {validationResults.issues.length > 0 && (
                    <div className="mt-2">
                      <p className="font-medium">Issues found:</p>
                      <ul className="list-disc list-inside mt-1">
                        {validationResults.issues.map((issue, index) => (
                          <li key={index}>
                            {issue.type}: {issue.customerId} ({issue.count} sales)
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                <div>
                  <p className="text-red-600">❌ Error</p>
                  <p>{validationResults.error}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CustomerDataFix;
