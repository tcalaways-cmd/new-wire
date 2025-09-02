# Amount Calculation Guide

## Important: Preventing Amount Calculation Issues

This document outlines the correct way to handle amount calculations in the Wire Management System to prevent inconsistencies between Customer and Sales tabs.

## Data Structure Understanding

### Sale Record Structure
```javascript
{
  subtotal: 270540,        // Amount before discount
  discount: 10,            // Discount percentage
  discountAmount: 27054,   // Discount amount
  totalAmount: 243486,     // Final amount after discount (subtotal - discountAmount)
  paidAmount: 243486,      // Amount paid for this specific sale
  remainingAmount: 0       // Remaining amount for this specific sale
}
```

### Customer Record Structure
```javascript
{
  totalAmount: 4004707,    // Sum of all sales totalAmount
  paidAmount: 400000,      // Sum of all sales paidAmount
  remainingAmount: 3604707 // Sum of all sales remainingAmount
}
```

## 🎯 UNIFIED SOLUTION (IMPLEMENTED)

### Single Source of Truth
All amount calculations now use **unified functions** in `utils.js`:
- `calculateCustomerAmounts(sales)` - For customer total amounts
- `calculateReportAmounts(sale, customerAmounts, previousRemaining, showRemainingBalance)` - For report amounts

### Benefits
✅ **Consistency**: Same calculation logic everywhere
✅ **Accuracy**: Built-in validation and error checking  
✅ **Maintainability**: One place to fix calculation issues
✅ **Debugging**: Comprehensive logging and validation

## Critical Rules

### 1. Subtotal Calculation
**❌ WRONG:**
```javascript
subtotal: sale.totalAmount + sale.discountAmount
```

**✅ CORRECT:**
```javascript
subtotal: sale.totalAmount
```

**Why:** `sale.totalAmount` already includes the discount calculation. Adding `discountAmount` double-counts the discount.

### 2. Paid Amount in Reports
**❌ WRONG:**
```javascript
paidAmount: sale.paidAmount || 0
```

**✅ CORRECT:**
```javascript
// For customer reports - use customer's total paid amount
paidAmount: customer.paidAmount || 0

// For sales reports - calculate total paid from all customer sales
let totalPaidAmount = 0;
allReceiptsSnapshot.docs.forEach(doc => {
  const data = doc.data();
  totalPaidAmount += Number(data.paidAmount || 0);
});
paidAmount: totalPaidAmount
```

**Why:** `sale.paidAmount` is only the amount paid for that specific sale. For reports, we need the total amount paid by the customer across all sales.

### 3. Subtotal Display in UI
**❌ WRONG:**
```javascript
{Math.round(selectedSale?.totalAmount)}
```

**✅ CORRECT:**
```javascript
{Math.round((selectedSale?.totalAmount || 0) + (selectedSale?.discountAmount || 0))}
```

**Why:** In the UI, subtotal should show the amount before discount, which is `totalAmount + discountAmount`.

### 4. Remaining Amount in Reports
**❌ WRONG:**
```javascript
// In PrintableReceipt.js
const finalRemaining = showRemainingBalance ? totalRemainingFinal : 0;

// In SalesTable.js - Wrong calculation
let totalRemainingFromAllMonths = 0;
allReceiptsSnapshot.docs.forEach(doc => {
  const data = doc.data();
  totalRemainingFromAllMonths += Number(data.remainingAmount || 0);
});
```

**✅ CORRECT:**
```javascript
// In PrintableReceipt.js
const finalRemaining = showRemainingBalance ? remainingAmount : 0;

// In SalesTable.js - Correct calculation
const customerTotalAmount = allReceiptsSnapshot.docs.reduce((sum, doc) => {
  const data = doc.data();
  return sum + Number(data.totalAmount || 0);
}, 0);

const customerActualRemaining = customerTotalAmount - totalPaidAmount;
const remainingAmountToShow = showRemainingBalance ? customerActualRemaining : (sale.remainingAmount || 0);
```

**Why:** When `showRemainingBalance` is true, use the customer's actual remaining amount (total amount - total paid) to ensure consistency with the Customer tab. Summing up individual sale remaining amounts can lead to incorrect calculations.

## Files to Check When Making Changes

1. `src/SalesTable.js` - `handlePrint` function
2. `src/CustomerManagement.js` - `handlePrintSale` function
3. `src/PrintableReceipt.js` - `generatePrintableHTML` function (especially remaining amount calculation)
4. `src/ReceiptForm.js` - Sale creation logic

## Testing Checklist

When making changes to amount calculations, always test:

1. ✅ Customer tab shows correct total paid amount
2. ✅ Sales tab report shows same paid amount as Customer tab
3. ✅ Individual sale reports show correct amounts
4. ✅ Subtotal and total amounts are consistent
5. ✅ Discount calculations are accurate

## Common Pitfalls

1. **Double-counting discount**: Adding `discountAmount` to `totalAmount`
2. **Using sale-specific amounts**: Using `sale.paidAmount` instead of customer total
3. **Inconsistent subtotal**: Different calculations in different parts of the app
4. **Missing null checks**: Not handling undefined/null values properly

## Debugging Tips

1. Check browser console for debug logs
2. Compare amounts between Customer and Sales tabs
3. Verify payment history calculations
4. Test with different discount scenarios
5. Check edge cases (zero amounts, null values)

---

**Last Updated:** $(date)
**Maintained by:** Development Team
