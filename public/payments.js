// ReadWell - Payments Management

const outstandingTotal = document.getElementById('outstandingTotal');
const successfulTotal = document.getElementById('successfulTotal');
const paymentCount = document.getElementById('paymentCount');

const unpaidFinesBody = document.getElementById('unpaidFinesBody');
const paymentHistoryBody = document.getElementById('paymentHistoryBody');

const fineMessage = document.getElementById('fineMessage');
const historyMessage = document.getElementById('historyMessage');

const fineSearch = document.getElementById('fineSearch');
const paymentMethod = document.getElementById('paymentMethod');
const refreshFinesButton = document.getElementById('refreshFines');

let unpaidFines = [];
let paymentHistory = [];


// Format Indian currency
function formatCurrency(amount) {
    return Number(amount).toLocaleString('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2
    });
}


// Format date
function formatDate(dateValue) {
    if (!dateValue) {
        return '-';
    }

    const dateString = String(dateValue).slice(0, 10);
    const parts = dateString.split('-');

    if (parts.length !== 3) {
        return dateString;
    }

    const [year, month, day] = parts;

    const monthName = new Date(
        Number(year),
        Number(month) - 1,
        1
    ).toLocaleString('en-IN', {
        month: 'short'
    });

    return `${day} ${monthName} ${year}`;
}


// Show outstanding fine records
function renderUnpaidFines() {
    const searchTerm = fineSearch.value.trim().toLowerCase();

    const filteredFines = unpaidFines.filter(fine => {
        return (
            String(fine.Fine_ID).includes(searchTerm) ||
            String(fine.Member_Name || '').toLowerCase().includes(searchTerm) ||
            String(fine.Title || '').toLowerCase().includes(searchTerm)
        );
    });

    unpaidFinesBody.innerHTML = '';

    if (filteredFines.length === 0) {
        unpaidFinesBody.innerHTML = `
            <tr>
                <td colspan="7" class="empty-state">
                    No matching unpaid fines found.
                </td>
            </tr>
        `;

        fineMessage.textContent =
            `Showing 0 of ${unpaidFines.length} unpaid fine records.`;

        return;
    }

    fineMessage.textContent =
        `Showing ${filteredFines.length} of ${unpaidFines.length} unpaid fine records.`;

    filteredFines.forEach(fine => {
        const row = document.createElement('tr');

        const values = [
            fine.Fine_ID,
            `${fine.Member_Name} (ID: ${fine.Member_ID})`,
            fine.Title,
            fine.Charge_Type,
            formatCurrency(fine.Amount)
        ];

        values.forEach(value => {
            const cell = document.createElement('td');
            cell.textContent = value ?? '-';
            row.appendChild(cell);
        });

        // Payment method
        const methodCell = document.createElement('td');
        methodCell.textContent = paymentMethod.value;
        row.appendChild(methodCell);

        // Payment action
        const actionCell = document.createElement('td');
        const payButton = document.createElement('button');

        payButton.type = 'button';
        payButton.className = 'btn';
        payButton.textContent = 'Record Payment';

    // Record payment
payButton.addEventListener('click', async () => {
    const fineId = fine.Fine_ID;
    const method = paymentMethod.value;
    const amount = formatCurrency(fine.Amount);

    const confirmed = confirm(
        `Record payment for Fine ID ${fineId}?\n\n` +
        `Amount: ${amount}\n` +
        `Payment Method: ${method}\n\n` +
        `Confirm only after the payment has actually been received.`
    );

    if (!confirmed) {
        return;
    }

    payButton.disabled = true;
    payButton.textContent = 'Recording...';

    try {
        const response = await fetch(
            `/api/librarian/fines/${fineId}/pay`,
            {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    paymentMethod: method
                })
            }
        );

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || 'Unable to record payment.'
            );
        }

        alert('Payment recorded successfully!');

        await refreshPayments();

    } catch (error) {
        alert(error.message || 'An error occurred while recording payment.');

        console.error('Record payment error:', error);

    } finally {
        payButton.disabled = false;
        payButton.textContent = 'Record Payment';
    }
});

        actionCell.appendChild(payButton);
        row.appendChild(actionCell);

        unpaidFinesBody.appendChild(row);
    });
}


// Load unpaid fines
async function loadUnpaidFines() {
    fineMessage.textContent = 'Loading outstanding fines...';

    try {
        const response = await fetch('/api/librarian/unpaid-fines');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || 'Unable to load unpaid fines.'
            );
        }

        unpaidFines = data.fines || [];

        const totalOutstanding = unpaidFines.reduce(
            (total, fine) => total + Number(fine.Amount),
            0
        );

        outstandingTotal.textContent = formatCurrency(totalOutstanding);

        renderUnpaidFines();

    } catch (error) {
        unpaidFines = [];

        outstandingTotal.textContent = formatCurrency(0);
        unpaidFinesBody.innerHTML = '';

        fineMessage.textContent =
            error.message || 'Unable to load outstanding fines.';

        fineMessage.className = 'message error';

        console.error('Load unpaid fines error:', error);
    }
}


// Load payment history
async function loadPaymentHistory() {
    historyMessage.textContent = 'Loading payment history...';

    try {
        const response = await fetch('/api/librarian/payments');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || 'Unable to load payment history.'
            );
        }

        paymentHistory = data.payments || [];

        renderPaymentHistory();

    } catch (error) {
        paymentHistory = [];

        paymentHistoryBody.innerHTML = '';

        historyMessage.textContent =
            error.message || 'Unable to load payment history.';

        historyMessage.className = 'message error';

        successfulTotal.textContent = formatCurrency(0);
        paymentCount.textContent = '0';

        console.error('Load payment history error:', error);
    }
}


// Display payment history
function renderPaymentHistory() {
    paymentHistoryBody.innerHTML = '';

    const successfulPayments = paymentHistory.filter(
        payment => payment.Payment_Status === 'SUCCESSFUL'
    );

    const totalSuccessful = successfulPayments.reduce(
        (total, payment) => total + Number(payment.Amount_Paid),
        0
    );

    successfulTotal.textContent = formatCurrency(totalSuccessful);
    paymentCount.textContent = successfulPayments.length;

    if (paymentHistory.length === 0) {
        historyMessage.textContent = 'No payment records found.';

        paymentHistoryBody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-state">
                    No payment history available.
                </td>
            </tr>
        `;

        return;
    }

    historyMessage.textContent =
        `Showing ${paymentHistory.length} payment records.`;

    paymentHistory.forEach(payment => {
        const row = document.createElement('tr');

        const values = [
            payment.Payment_ID,
            payment.Fine_ID,
            formatCurrency(payment.Amount_Paid),
            payment.Payment_Method,
            formatDate(payment.Payment_Date),
            payment.Payment_Status
        ];

        values.forEach(value => {
            const cell = document.createElement('td');
            cell.textContent = value ?? '-';
            row.appendChild(cell);
        });

        paymentHistoryBody.appendChild(row);
    });
}


// Refresh records
async function refreshPayments() {
    refreshFinesButton.disabled = true;

    try {
        await Promise.all([
            loadUnpaidFines(),
            loadPaymentHistory()
        ]);
    } finally {
        refreshFinesButton.disabled = false;
    }
}


// Search outstanding fines
fineSearch.addEventListener('input', renderUnpaidFines);


// Update displayed payment method
paymentMethod.addEventListener('change', renderUnpaidFines);


// Refresh button
refreshFinesButton.addEventListener('click', refreshPayments);


// Load data when page opens
refreshPayments();
