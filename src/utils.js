// Utility functions for customer management

// Generate a simple customer ID (1, 2, 3, etc.)
export const generateCustomerId = async (db) => {
  const { collection, query, orderBy, getDocs } = await import('firebase/firestore');
  
  console.log('generateCustomerId called');
  
  try {
    // Get all receipts to find the highest existing customer ID
    const receiptsQuery = query(collection(db, 'receipts'), orderBy('date', 'desc'));
    const receiptsSnapshot = await getDocs(receiptsQuery);
    
    console.log(`Found ${receiptsSnapshot.docs.length} total receipts`);
    
    let highestId = 0;
    
    // Find the highest customer ID number from existing receipts
    receiptsSnapshot.docs.forEach(doc => {
      const data = doc.data();
      if (data.customerId) {
        console.log(`Processing receipt with customerId: ${data.customerId}`);
        // Check for simple numeric IDs
        if (!isNaN(data.customerId)) {
          const idNumber = parseInt(data.customerId);
          if (idNumber > highestId) {
            highestId = idNumber;
            console.log(`New highest ID found: ${highestId}`);
          }
        }
        // Also check for old cus- format IDs and extract number
        else if (data.customerId.startsWith('cus-')) {
          const idNumber = parseInt(data.customerId.replace('cus-', ''));
          if (!isNaN(idNumber) && idNumber > highestId) {
            highestId = idNumber;
            console.log(`New highest ID found from cus- format: ${highestId}`);
          }
        }
        // Also check for CUST- format IDs (long ones) and extract number if possible
        else if (data.customerId.startsWith('CUST-')) {
          // Try to extract a number from the long ID for better sequencing
          const match = data.customerId.match(/(\d+)/);
          if (match) {
            const idNumber = parseInt(match[1]);
            if (!isNaN(idNumber) && idNumber > highestId) {
              highestId = idNumber;
              console.log(`New highest ID found from CUST- format: ${highestId}`);
            }
          }
        }
      }
    });
    
    // Generate next ID - start from 1 if no existing IDs found
    const nextId = highestId + 1;
    console.log(`Generated customer ID: ${nextId} (highest found: ${highestId})`);
    return nextId.toString();
  } catch (error) {
    console.error('Error generating customer ID:', error);
    // Fallback - start from 1 instead of timestamp
    console.log('Using fallback ID generation');
    return '1';
  }
};

// Check if a customer ID already exists
export const checkCustomerIdExists = async (db, customerId) => {
  const { collection, query, where, getDocs } = await import('firebase/firestore');
  const receiptsQuery = query(collection(db, 'receipts'), where('customerId', '==', customerId));
  const querySnapshot = await getDocs(receiptsQuery);
  const exists = !querySnapshot.empty;
  console.log(`checkCustomerIdExists: Checking if "${customerId}" exists - Result: ${exists}`);
  if (exists) {
    console.log(`Found ${querySnapshot.docs.length} receipts with customerId: ${customerId}`);
  }
  return exists;
};

// Generate a unique customer ID that doesn't exist in the database
export const generateUniqueCustomerId = async (db) => {
  let customerId;
  let attempts = 0;
  const maxAttempts = 10;
  
  console.log('generateUniqueCustomerId called');
  
  do {
    customerId = await generateCustomerId(db);
    console.log(`Attempt ${attempts + 1}: Generated ID: ${customerId}`);
    attempts++;
    
    if (attempts > maxAttempts) {
      throw new Error('Unable to generate unique customer ID after maximum attempts');
    }
    
    const exists = await checkCustomerIdExists(db, customerId);
    console.log(`ID ${customerId} exists in database: ${exists}`);
    
  } while (await checkCustomerIdExists(db, customerId));
  
  console.log(`Final unique customer ID: ${customerId}`);
  return customerId;
};

// Get or create customer ID for a phone number
export const getOrCreateCustomerId = async (db, customerPhone) => {
  if (!customerPhone) return null;
  
  const { collection, query, where, getDocs, orderBy } = await import('firebase/firestore');
  
  // First, check if this phone number already has a customer ID
  const existingReceiptsQuery = query(
    collection(db, 'receipts'), 
    where('customerPhone', '==', customerPhone),
    orderBy('date', 'desc')
  );
  const existingSnapshot = await getDocs(existingReceiptsQuery);
  
  if (!existingSnapshot.empty) {
    // Check if any existing receipt has a customerId
    const receiptWithId = existingSnapshot.docs.find(doc => doc.data().customerId);
    if (receiptWithId) {
      return receiptWithId.data().customerId;
    }
  }
  
  // If no customer ID exists, generate a new one
  return await generateUniqueCustomerId(db);
};

// Function to migrate all customer IDs to simple sequential numbers
export const migrateToSimpleCustomerIds = async (db) => {
  const { collection, query, orderBy, getDocs, updateDoc, doc } = await import('firebase/firestore');
  
  try {
    console.log('Starting migration to simple customer IDs...');
    
    const allReceiptsQuery = query(collection(db, 'receipts'), orderBy('date', 'desc'));
    const querySnapshot = await getDocs(allReceiptsQuery);
    
    const receiptsToUpdate = [];
    const customerIdMap = new Map(); // Map phone numbers to customer IDs
    let nextId = 1;
    
    querySnapshot.docs.forEach(doc => {
      const data = doc.data();
      if (data.customerPhone) {
        receiptsToUpdate.push({ id: doc.id, data });
      }
    });
    
    console.log(`Found ${receiptsToUpdate.length} receipts to update`);
    
    // Process receipts in batches
    const batchSize = 10;
    for (let i = 0; i < receiptsToUpdate.length; i += batchSize) {
      const batch = receiptsToUpdate.slice(i, i + batchSize);
      
      for (const receipt of batch) {
        const { id, data } = receipt;
        const customerPhone = data.customerPhone;
        
        if (!customerPhone) {
          console.log(`Skipping receipt ${id} - no customer phone`);
          continue;
        }
        
        // Get or create customer ID for this phone number
        let customerId = customerIdMap.get(customerPhone);
        if (!customerId) {
          customerId = nextId.toString();
          customerIdMap.set(customerPhone, customerId);
          nextId++;
          console.log(`Generated simple customer ID ${customerId} for phone ${customerPhone}`);
        }
        
        // Update the receipt with the simple customer ID
        const receiptRef = doc(db, 'receipts', id);
        await updateDoc(receiptRef, {
          customerId: customerId
        });
        
        console.log(`Updated receipt ${id} with simple customer ID ${customerId}`);
      }
      
      // Small delay between batches to avoid overwhelming Firestore
      if (i + batchSize < receiptsToUpdate.length) {
        await new Promise(resolve => setTimeout(resolve, 1000));
      }
    }
    
    console.log('Migration to simple customer IDs completed successfully');
    console.log('Customer ID mapping:', Object.fromEntries(customerIdMap));
    return customerIdMap;
    
  } catch (error) {
    console.error('Error during migration to simple customer IDs:', error);
    throw error;
  }
}; 

/**
 * Validates amount calculations to prevent common errors
 * @param {Object} sale - Sale object
 * @param {Object} customer - Customer object (optional)
 * @returns {Object} Validation result
 */
export const validateAmountCalculations = (sale, customer = null) => {
  const errors = [];
  const warnings = [];

  // Validate sale structure
  if (!sale) {
    errors.push('Sale object is required');
    return { errors, warnings, isValid: false };
  }

  // Check for required fields
  const requiredFields = ['totalAmount', 'paidAmount', 'remainingAmount'];
  requiredFields.forEach(field => {
    if (typeof sale[field] !== 'number' || isNaN(sale[field])) {
      errors.push(`Invalid ${field}: ${sale[field]}`);
    }
  });

  // Validate amount relationships
  if (sale.totalAmount !== undefined && sale.paidAmount !== undefined && sale.remainingAmount !== undefined) {
    const expectedRemaining = sale.totalAmount - sale.paidAmount;
    if (Math.abs(sale.remainingAmount - expectedRemaining) > 0.01) {
      errors.push(`Amount mismatch: totalAmount(${sale.totalAmount}) - paidAmount(${sale.paidAmount}) should equal remainingAmount(${sale.remainingAmount})`);
    }
  }

  // Validate discount calculations
  if (sale.subtotal !== undefined && sale.discountAmount !== undefined && sale.totalAmount !== undefined) {
    const expectedTotal = sale.subtotal - sale.discountAmount;
    if (Math.abs(sale.totalAmount - expectedTotal) > 0.01) {
      errors.push(`Discount calculation error: subtotal(${sale.subtotal}) - discountAmount(${sale.discountAmount}) should equal totalAmount(${sale.totalAmount})`);
    }
  }

  // Validate customer consistency if provided
  if (customer && sale.customerId) {
    if (customer.paidAmount !== undefined && sale.paidAmount !== undefined) {
      if (sale.paidAmount > customer.paidAmount) {
        warnings.push(`Sale paidAmount(${sale.paidAmount}) is greater than customer total paidAmount(${customer.paidAmount})`);
      }
    }
  }

  return {
    errors,
    warnings,
    isValid: errors.length === 0
  };
};

/**
 * Validates report amount consistency
 * @param {Object} reportData - Report data object
 * @returns {Object} Validation result
 */
export const validateReportAmounts = (reportData) => {
  const errors = [];
  const warnings = [];

  const { subtotal, totalAmount, paidAmount, remainingAmount, previousRemaining } = reportData;

  // Validate basic calculations
  if (subtotal !== undefined && totalAmount !== undefined) {
    if (subtotal < totalAmount) {
      warnings.push('Subtotal should typically be >= totalAmount (unless there are special cases)');
    }
  }

  if (totalAmount !== undefined && paidAmount !== undefined && remainingAmount !== undefined) {
    const expectedRemaining = totalAmount - paidAmount;
    if (Math.abs(remainingAmount - expectedRemaining) > 0.01) {
      errors.push(`Report amount mismatch: totalAmount(${totalAmount}) - paidAmount(${paidAmount}) should equal remainingAmount(${remainingAmount})`);
    }
  }

  // Validate with previous remaining
  if (previousRemaining !== undefined && subtotal !== undefined && totalAmount !== undefined) {
    const expectedTotal = subtotal + previousRemaining;
    if (Math.abs(totalAmount - expectedTotal) > 0.01) {
      warnings.push(`Previous remaining calculation may be incorrect: subtotal(${subtotal}) + previousRemaining(${previousRemaining}) should equal totalAmount(${totalAmount})`);
    }
  }

  return {
    errors,
    warnings,
    isValid: errors.length === 0
  };
};

/**
 * Logs amount calculation debug information
 * @param {string} context - Context of the calculation
 * @param {Object} data - Data object to log
 */
export const logAmountDebug = (context, data) => {
  console.log(`🔢 Amount Debug [${context}]:`, {
    ...data,
    timestamp: new Date().toISOString()
  });
};

/**
 * UNIFIED CUSTOMER CALCULATION FUNCTION
 * This is the single source of truth for all customer amount calculations
 * @param {Array} sales - Array of sale objects for the customer
 * @returns {Object} Calculated customer amounts
 */
export const calculateCustomerAmounts = (sales) => {
  if (!sales || !Array.isArray(sales) || sales.length === 0) {
    return {
      totalAmount: 0,
      paidAmount: 0,
      remainingAmount: 0,
      salesCount: 0
    };
  }

  let totalAmount = 0;
  let paidAmount = 0;
  let remainingAmount = 0;

  sales.forEach(sale => {
    // Use Math.round to avoid floating point issues
    totalAmount += Math.round(Number(sale.totalAmount || 0));
    paidAmount += Math.round(Number(sale.paidAmount || 0));
    remainingAmount += Math.round(Number(sale.remainingAmount || 0));
  });

  // Double-check: remainingAmount should equal totalAmount - paidAmount
  const calculatedRemaining = totalAmount - paidAmount;
  
  // Log warning if there's a significant discrepancy
  if (Math.abs(remainingAmount - calculatedRemaining) > 1) {
    console.warn('⚠️ Customer amount calculation discrepancy:', {
      salesRemainingSum: remainingAmount,
      calculatedRemaining,
      difference: remainingAmount - calculatedRemaining,
      recommendation: 'Use calculatedRemaining for accuracy'
    });
    // Use the calculated remaining for accuracy
    remainingAmount = calculatedRemaining;
  }

  return {
    totalAmount,
    paidAmount,
    remainingAmount,
    salesCount: sales.length
  };
};

/**
 * UNIFIED REPORT CALCULATION FUNCTION
 * This ensures consistent calculations for all reports
 * @param {Object} sale - The current sale object
 * @param {Object} customerAmounts - Pre-calculated customer amounts
 * @param {number} previousRemaining - Previous remaining amount (optional)
 * @param {boolean} showRemainingBalance - Whether to show total remaining balance
 * @param {Array} paymentHistory - Payment history for this specific sale (optional)
 * @returns {Object} Calculated report amounts
 */
export const calculateReportAmounts = (sale, customerAmounts, previousRemaining = 0, showRemainingBalance = true, paymentHistory = []) => {
  const saleAmount = Math.round(Number(sale.totalAmount || 0));
  const salePaidAmount = Math.round(Number(sale.paidAmount || 0));
  const saleRemainingAmount = Math.round(Number(sale.remainingAmount || 0));
  
  // Calculate actual total amount paid for this specific sale from payment history
  let actualPaidAmount = salePaidAmount; // Start with the initial payment
  
  console.log('🔧 calculateReportAmounts Debug:', {
    saleId: sale.id,
    billNumber: sale.billNumber,
    salePaidAmount,
    paymentHistoryLength: paymentHistory ? paymentHistory.length : 0,
    paymentHistory: paymentHistory
  });
  
  if (paymentHistory && paymentHistory.length > 0) {
    // Sum up all payments for this specific sale
    const salePayments = paymentHistory.filter(payment => 
      payment.saleId === sale.id || payment.billNumber === sale.billNumber
    );
    
    console.log('🔧 Filtered sale payments:', {
      saleId: sale.id,
      billNumber: sale.billNumber,
      salePayments,
      salePaymentsLength: salePayments.length
    });
    
    const totalPaidForThisSale = salePayments.reduce((sum, payment) => {
      return sum + Math.round(Number(payment.amount || 0));
    }, 0);
    
    console.log('🔧 Payment calculation:', {
      totalPaidForThisSale,
      salePaidAmount,
      actualPaidAmount: Math.max(salePaidAmount, totalPaidForThisSale)
    });
    
    // Use the higher of the two values (salePaidAmount or calculated from payment history)
    actualPaidAmount = Math.max(salePaidAmount, totalPaidForThisSale);
  }
  
  const totalPaidAmount = Math.round(Number(customerAmounts.paidAmount || 0));
  const totalRemainingAmount = Math.round(Number(customerAmounts.remainingAmount || 0));
  
  // Calculate subtotal (amount before discount)
  const subtotal = saleAmount + Math.round(Number(sale.discountAmount || 0));
  
  // Calculate total amount including previous remaining
  const totalAmount = saleAmount + previousRemaining;
  
  // Use appropriate remaining amount based on showRemainingBalance setting
  const remainingAmount = showRemainingBalance ? totalRemainingAmount : saleRemainingAmount;
  
  // Calculate the correct paid amount from remaining amount to ensure consistency
  const calculatedPaidAmount = totalAmount - remainingAmount;
  actualPaidAmount = Math.max(actualPaidAmount, calculatedPaidAmount);
  
  console.log('🔧 Final paid amount calculation:', {
    salePaidAmount,
    actualPaidAmount,
    calculatedPaidAmount,
    totalAmount,
    remainingAmount
  });
  
  return {
    subtotal,
    totalAmount,
    paidAmount: actualPaidAmount,
    remainingAmount,
    previousRemaining,
    saleAmount,
    salePaidAmount,
    saleRemainingAmount,
    customerTotalAmount: customerAmounts.totalAmount,
    customerPaidAmount: customerAmounts.paidAmount,
    customerRemainingAmount: customerAmounts.remainingAmount
  };
}; 