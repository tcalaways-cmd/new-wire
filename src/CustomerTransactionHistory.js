import React, { useState, useEffect } from 'react';
import { collection, getDocs, query, orderBy, where } from 'firebase/firestore';
import { db } from './firebase';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

function CustomerTransactionHistory() {
  const [customers, setCustomers] = useState([]);
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [startDate, setStartDate] = useState('2024-12-03');
  const [endDate, setEndDate] = useState('2025-03-01');
  const [transactions, setTransactions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [customerLoading, setCustomerLoading] = useState(true);

  useEffect(() => {
    fetchCustomers();
  }, []);

  useEffect(() => {
    if (selectedCustomer) {
      fetchTransactions();
    }
  }, [selectedCustomer, startDate, endDate]);

  const fetchCustomers = async () => {
    try {
      setCustomerLoading(true);
      const salesQuery = query(collection(db, 'receipts'), orderBy('date', 'desc'));
      const querySnapshot = await getDocs(salesQuery);
      const salesList = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      // Get unique customers
      const uniqueCustomers = [];
      const customerMap = new Map();
      
      salesList.forEach(sale => {
        if (sale.customerPhone && sale.customerName) {
          if (!customerMap.has(sale.customerPhone)) {
            customerMap.set(sale.customerPhone, {
              phone: sale.customerPhone,
              name: sale.customerName,
              customerId: sale.customerId || 'N/A'
            });
            uniqueCustomers.push({
              phone: sale.customerPhone,
              name: sale.customerName,
              customerId: sale.customerId || 'N/A'
            });
          }
        }
      });

      setCustomers(uniqueCustomers);
    } catch (error) {
      console.error('Error fetching customers:', error);
    } finally {
      setCustomerLoading(false);
    }
  };

  const fetchTransactions = async () => {
    if (!selectedCustomer) return;

    try {
      setLoading(true);
      const startDateObj = new Date(startDate);
      const endDateObj = new Date(endDate);
      endDateObj.setHours(23, 59, 59, 999); // End of day

      const salesQuery = query(
        collection(db, 'receipts'),
        where('customerPhone', '==', selectedCustomer),
        orderBy('date', 'desc')
      );
      
      const querySnapshot = await getDocs(salesQuery);
      const salesList = querySnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));

      // Filter by date range
      const filteredTransactions = salesList.filter(sale => {
        const saleDate = new Date(sale.date);
        return saleDate >= startDateObj && saleDate <= endDateObj;
      });

      // Get payment history for the customer
      const paymentQuery = query(
        collection(db, 'paymentHistory'),
        where('customerPhone', '==', selectedCustomer),
        orderBy('date', 'desc')
      );
      
      const paymentSnapshot = await getDocs(paymentQuery);
      const paymentList = paymentSnapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data(),
        type: 'payment'
      }));

      // Filter payments by date range
      const filteredPayments = paymentList.filter(payment => {
        const paymentDate = new Date(payment.date);
        return paymentDate >= startDateObj && paymentDate <= endDateObj;
      });

      // Combine and sort all transactions
      const allTransactions = [...filteredTransactions, ...filteredPayments].sort((a, b) => {
        return new Date(b.date) - new Date(a.date);
      });

      setTransactions(allTransactions);
    } catch (error) {
      console.error('Error fetching transactions:', error);
    } finally {
      setLoading(false);
    }
  };

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const formatTime = (dateString) => {
    return new Date(dateString).toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const getTransactionType = (transaction) => {
    if (transaction.type === 'payment') {
      return 'Payment';
    }
    return 'Sale';
  };

  const getTransactionAmount = (transaction) => {
    if (transaction.type === 'payment') {
      return transaction.amount;
    }
    return transaction.totalAmount;
  };

  const getTransactionMethod = (transaction) => {
    if (transaction.type === 'payment') {
      return transaction.paymentMethod || 'N/A';
    }
    return transaction.paymentMethod || 'N/A';
  };

  const getSelectedCustomerName = () => {
    const customer = customers.find(c => c.phone === selectedCustomer);
    return customer ? customer.name : 'N/A';
  };

  const getSelectedCustomerId = () => {
    const customer = customers.find(c => c.phone === selectedCustomer);
    return customer ? customer.customerId : 'N/A';
  };

  const handlePrint = () => {
    if (!selectedCustomer || transactions.length === 0) return;

    const doc = new jsPDF();
    const customerName = getSelectedCustomerName();
    const customerId = getSelectedCustomerId();

    // Header
    doc.setFontSize(20);
    doc.text('Customer Transaction History', 105, 20, { align: 'center' });
    
    doc.setFontSize(12);
    doc.text(`Customer: ${customerName}`, 20, 35);
    doc.text(`Customer ID: ${customerId}`, 20, 42);
    doc.text(`Phone: ${selectedCustomer}`, 20, 49);
    doc.text(`Period: ${startDate} to ${endDate}`, 20, 56);
    doc.text(`Generated: ${new Date().toLocaleDateString()}`, 20, 63);

    // Table data
    const tableData = transactions.map(transaction => [
      formatDate(transaction.date),
      formatTime(transaction.date),
      getTransactionType(transaction),
      transaction.type === 'payment' ? 
        (() => {
          let method = transaction.paymentMethod || 'N/A';
          if (transaction.paymentMethod === 'Online Payment' && transaction.onlinePaymentDetails) {
            method = `Online Payment (${transaction.onlinePaymentDetails})`;
          }
          return method;
        })() :
        (transaction.paymentMethod || 'N/A'),
      `Rs. ${getTransactionAmount(transaction).toFixed(2)}`,
      transaction.type === 'payment' ? 
        (() => {
          let details = transaction.comment || transaction.paymentComment || 'N/A';
          if (transaction.onlinePaymentDetails) {
            details += ` | Online: ${transaction.onlinePaymentDetails}`;
          }
          if (transaction.chequeNumber) {
            details += ` | Cheque: ${transaction.chequeNumber}`;
          }
          return details;
        })() :
        (transaction.items ? transaction.items.map(item => item.name).join(', ') : 'N/A')
    ]);

    // Create table
    autoTable(doc, {
      head: [['Date', 'Time', 'Type', 'Method', 'Amount', 'Details']],
      body: tableData,
      startY: 75,
      styles: {
        fontSize: 8,
        cellPadding: 2
      },
      headStyles: {
        fillColor: [66, 139, 202],
        textColor: 255
      }
    });

    // Summary
    const totalSales = transactions
      .filter(t => t.type !== 'payment')
      .reduce((sum, t) => sum + (t.totalAmount || 0), 0);
    
    const totalPayments = transactions
      .filter(t => t.type === 'payment')
      .reduce((sum, t) => sum + (t.amount || 0), 0);

    const finalY = doc.lastAutoTable.finalY + 10;
    doc.setFontSize(12);
    doc.text(`Total Sales: Rs. ${totalSales.toFixed(2)}`, 20, finalY);
    doc.text(`Total Payments: Rs. ${totalPayments.toFixed(2)}`, 20, finalY + 7);
    doc.text(`Net Balance: Rs. ${(totalSales - totalPayments).toFixed(2)}`, 20, finalY + 14);

    doc.save(`Transaction_History_${customerName}_${startDate}_${endDate}.pdf`);
  };

  const exportToCSV = () => {
    if (!selectedCustomer || transactions.length === 0) return;

    const headers = ['Date', 'Time', 'Type', 'Method', 'Amount', 'Details'];
    const csvData = transactions.map(transaction => [
      formatDate(transaction.date),
      formatTime(transaction.date),
      getTransactionType(transaction),
      transaction.type === 'payment' ? 
        (() => {
          let method = transaction.paymentMethod || 'N/A';
          if (transaction.paymentMethod === 'Online Payment' && transaction.onlinePaymentDetails) {
            method = `Online Payment (${transaction.onlinePaymentDetails})`;
          }
          return method;
        })() :
        (transaction.paymentMethod || 'N/A'),
      getTransactionAmount(transaction).toFixed(2),
      transaction.type === 'payment' ? 
        (() => {
          let details = transaction.comment || transaction.paymentComment || 'N/A';
          if (transaction.onlinePaymentDetails) {
            details += ` | Online: ${transaction.onlinePaymentDetails}`;
          }
          if (transaction.chequeNumber) {
            details += ` | Cheque: ${transaction.chequeNumber}`;
          }
          return details;
        })() :
        (transaction.items ? transaction.items.map(item => item.name).join(', ') : 'N/A')
    ]);

    const csvContent = [headers, ...csvData]
      .map(row => row.map(cell => `"${cell}"`).join(','))
      .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Transaction_History_${getSelectedCustomerName()}_${startDate}_${endDate}.csv`;
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white shadow rounded-lg p-6">
        <h2 className="text-2xl font-bold text-gray-900 mb-6">Customer Transaction History</h2>
        
        {/* Filters */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Select Customer
            </label>
            <select
              value={selectedCustomer}
              onChange={(e) => setSelectedCustomer(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">Choose a customer...</option>
              {customers.map((customer, index) => (
                <option key={index} value={customer.phone}>
                  {customer.customerId} - {customer.name} ({customer.phone})
                </option>
              ))}
            </select>
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Start Date
            </label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              End Date
            </label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
          
          <div className="flex items-end">
            <button
              onClick={fetchTransactions}
              disabled={!selectedCustomer || loading}
              className="w-full bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 disabled:bg-gray-400 disabled:cursor-not-allowed"
            >
              {loading ? 'Loading...' : 'Refresh'}
            </button>
          </div>
        </div>

        {/* Customer Info */}
        {selectedCustomer && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <span className="text-sm font-medium text-gray-700">Customer Name:</span>
                <p className="text-lg font-semibold text-gray-900">{getSelectedCustomerName()}</p>
              </div>
              <div>
                <span className="text-sm font-medium text-gray-700">Customer ID:</span>
                <p className="text-lg font-semibold text-gray-900">{getSelectedCustomerId()}</p>
              </div>
              <div>
                <span className="text-sm font-medium text-gray-700">Phone:</span>
                <p className="text-lg font-semibold text-gray-900">{selectedCustomer}</p>
              </div>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        {selectedCustomer && transactions.length > 0 && (
          <div className="flex space-x-4 mb-6">
            <button
              onClick={handlePrint}
              className="bg-green-600 text-white px-4 py-2 rounded-md hover:bg-green-700 flex items-center space-x-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2-2v4a2 2 0 002 2h6a2 2 0 002-2z" />
              </svg>
              <span>Print PDF</span>
            </button>
            
            <button
              onClick={exportToCSV}
              className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 flex items-center space-x-2"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
              <span>Export CSV</span>
            </button>
          </div>
        )}

        {/* Transactions Table */}
        {selectedCustomer && (
          <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-200 bg-gray-50">
              <h3 className="text-lg font-medium text-gray-900">
                Transactions ({transactions.length})
              </h3>
            </div>
            
            {loading ? (
              <div className="p-6 text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto"></div>
                <p className="mt-2 text-gray-600">Loading transactions...</p>
              </div>
            ) : transactions.length === 0 ? (
              <div className="p-6 text-center text-gray-500">
                No transactions found for the selected customer and date range.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-gray-200">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Date & Time
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Type
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Method
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Amount
                      </th>
                      <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                        Details
                      </th>
                    </tr>
                  </thead>
                  <tbody className="bg-white divide-y divide-gray-200">
                    {transactions.map((transaction, index) => (
                      <tr key={transaction.id || index} className="hover:bg-gray-50">
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <div>
                            <div className="font-medium">{formatDate(transaction.date)}</div>
                            <div className="text-gray-500">{formatTime(transaction.date)}</div>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                            getTransactionType(transaction) === 'Payment' 
                              ? 'bg-green-100 text-green-800' 
                              : 'bg-blue-100 text-blue-800'
                          }`}>
                            {getTransactionType(transaction)}
                          </span>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          {getTransactionMethod(transaction)}
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                          <div className={`font-semibold ${
                            getTransactionType(transaction) === 'Payment' 
                              ? 'text-green-600' 
                              : 'text-blue-600'
                          }`}>
                            Rs. {getTransactionAmount(transaction).toFixed(2)}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-gray-900">
                                                     {transaction.type === 'payment' ? (
                             <div>
                               <div className="font-medium">
                                 {transaction.comment || transaction.paymentComment || 'N/A'}
                               </div>
                               {transaction.onlinePaymentDetails && (
                                 <div className="text-gray-500 text-xs">
                                   Online Details: {transaction.onlinePaymentDetails}
                                 </div>
                               )}
                               {transaction.chequeNumber && (
                                 <div className="text-gray-500 text-xs">
                                   Cheque: {transaction.chequeNumber}
                                 </div>
                               )}
                             </div>
                           ) : (
                            <div>
                              <div className="font-medium">
                                {transaction.items ? transaction.items.map(item => item.name).join(', ') : 'N/A'}
                              </div>
                              {transaction.remainingAmount > 0 && (
                                <div className="text-red-500 text-xs">
                                  Remaining: Rs. {transaction.remainingAmount.toFixed(2)}
                                </div>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Summary */}
        {selectedCustomer && transactions.length > 0 && (
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-6">
            <h3 className="text-lg font-medium text-gray-900 mb-4">Summary</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-white p-4 rounded-lg border border-gray-200">
                <div className="text-sm font-medium text-gray-500">Total Sales</div>
                <div className="text-2xl font-bold text-blue-600">
                  Rs. {transactions
                    .filter(t => t.type !== 'payment')
                    .reduce((sum, t) => sum + (t.totalAmount || 0), 0)
                    .toFixed(2)}
                </div>
              </div>
              
              <div className="bg-white p-4 rounded-lg border border-gray-200">
                <div className="text-sm font-medium text-gray-500">Total Payments</div>
                <div className="text-2xl font-bold text-green-600">
                  Rs. {transactions
                    .filter(t => t.type === 'payment')
                    .reduce((sum, t) => sum + (t.amount || 0), 0)
                    .toFixed(2)}
                </div>
              </div>
              
              <div className="bg-white p-4 rounded-lg border border-gray-200">
                <div className="text-sm font-medium text-gray-500">Net Balance</div>
                <div className={`text-2xl font-bold ${
                  (transactions
                    .filter(t => t.type !== 'payment')
                    .reduce((sum, t) => sum + (t.totalAmount || 0), 0) -
                   transactions
                    .filter(t => t.type === 'payment')
                    .reduce((sum, t) => sum + (t.amount || 0), 0)) >= 0 
                    ? 'text-red-600' 
                    : 'text-green-600'
                }`}>
                  Rs. {(transactions
                    .filter(t => t.type !== 'payment')
                    .reduce((sum, t) => sum + (t.totalAmount || 0), 0) -
                   transactions
                    .filter(t => t.type === 'payment')
                    .reduce((sum, t) => sum + (t.amount || 0), 0))
                    .toFixed(2)}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default CustomerTransactionHistory;
