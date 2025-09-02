// Utility script to fix customer ID grouping issues
// This script helps identify and fix duplicate customers that are grouped by phone instead of customer ID

import { collection, getDocs, query, orderBy, updateDoc, doc } from 'firebase/firestore';
import { db } from './firebase';

export const fixCustomerIdGrouping = async () => {
  try {
    console.log('Starting customer ID grouping fix...');
    
    // Get all receipts
    const salesQuery = query(collection(db, 'receipts'), orderBy('date', 'desc'));
    const querySnapshot = await getDocs(salesQuery);
    const salesList = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    console.log(`Found ${salesList.length} sales records`);

    // Group by customer ID to identify duplicates
    const customerGroups = {};
    const phoneToCustomerId = {};

    salesList.forEach(sale => {
      const customerId = sale.customerId || sale.customerPhone;
      const phone = sale.customerPhone;
      
      if (!customerId) {
        console.log('Skipping sale without customer ID or phone:', sale);
        return;
      }

      if (!customerGroups[customerId]) {
        customerGroups[customerId] = [];
      }
      customerGroups[customerId].push(sale);

      // Track phone to customer ID mapping
      if (phone && !phoneToCustomerId[phone]) {
        phoneToCustomerId[phone] = customerId;
      }
    });

    // Find customers with multiple names (potential duplicates)
    const duplicates = [];
    Object.entries(customerGroups).forEach(([customerId, sales]) => {
      const names = [...new Set(sales.map(sale => sale.customerName?.trim()).filter(Boolean))];
      const phones = [...new Set(sales.map(sale => sale.customerPhone).filter(Boolean))];
      
      if (names.length > 1 || phones.length > 1) {
        duplicates.push({
          customerId,
          names,
          phones,
          salesCount: sales.length,
          sales: sales
        });
      }
    });

    console.log(`Found ${duplicates.length} potential duplicate customers:`);
    duplicates.forEach(dup => {
      console.log(`Customer ID: ${dup.customerId}`);
      console.log(`  Names: ${dup.names.join(', ')}`);
      console.log(`  Phones: ${dup.phones.join(', ')}`);
      console.log(`  Sales count: ${dup.salesCount}`);
    });

    // Fix duplicates by standardizing customer information
    let fixedCount = 0;
    for (const duplicate of duplicates) {
      const { customerId, sales } = duplicate;
      
      // Get the most common name and phone
      const nameCounts = {};
      const phoneCounts = {};
      
      sales.forEach(sale => {
        const name = sale.customerName?.trim();
        const phone = sale.customerPhone;
        
        if (name) nameCounts[name] = (nameCounts[name] || 0) + 1;
        if (phone) phoneCounts[phone] = (phoneCounts[phone] || 0) + 1;
      });
      
      const standardName = Object.entries(nameCounts)
        .sort(([,a], [,b]) => b - a)[0]?.[0] || '';
      const standardPhone = Object.entries(phoneCounts)
        .sort(([,a], [,b]) => b - a)[0]?.[0] || '';

      // Update all sales for this customer with standardized information
      for (const sale of sales) {
        const saleDoc = doc(db, 'receipts', sale.id);
        await updateDoc(saleDoc, {
          customerName: standardName,
          customerPhone: standardPhone,
          customerId: customerId
        });
      }
      
      fixedCount++;
      console.log(`Fixed customer ${customerId}: ${standardName} (${standardPhone})`);
    }

    console.log(`Successfully fixed ${fixedCount} duplicate customers`);
    return { success: true, fixedCount, duplicates: duplicates.length };

  } catch (error) {
    console.error('Error fixing customer ID grouping:', error);
    return { success: false, error: error.message };
  }
};

export const validateCustomerData = async () => {
  try {
    console.log('Validating customer data...');
    
    const salesQuery = query(collection(db, 'receipts'), orderBy('date', 'desc'));
    const querySnapshot = await getDocs(salesQuery);
    const salesList = querySnapshot.docs.map(doc => ({
      id: doc.id,
      ...doc.data()
    }));

    // Group by customer ID
    const customerGroups = {};
    salesList.forEach(sale => {
      const customerId = sale.customerId || sale.customerPhone;
      if (!customerId) return;
      
      if (!customerGroups[customerId]) {
        customerGroups[customerId] = [];
      }
      customerGroups[customerId].push(sale);
    });

    const issues = [];
    Object.entries(customerGroups).forEach(([customerId, sales]) => {
      const names = [...new Set(sales.map(sale => sale.customerName?.trim()).filter(Boolean))];
      const phones = [...new Set(sales.map(sale => sale.customerPhone).filter(Boolean))];
      
      if (names.length > 1) {
        issues.push({
          type: 'multiple_names',
          customerId,
          names,
          count: sales.length
        });
      }
      
      if (phones.length > 1) {
        issues.push({
          type: 'multiple_phones',
          customerId,
          phones,
          count: sales.length
        });
      }
      
      if (!sales.some(sale => sale.customerId)) {
        issues.push({
          type: 'missing_customer_id',
          customerId,
          count: sales.length
        });
      }
    });

    console.log(`Found ${issues.length} data issues:`);
    issues.forEach(issue => {
      console.log(`- ${issue.type}: ${issue.customerId} (${issue.count} sales)`);
    });

    return { success: true, issues };

  } catch (error) {
    console.error('Error validating customer data:', error);
    return { success: false, error: error.message };
  }
}; 