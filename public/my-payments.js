document.addEventListener('DOMContentLoaded', () => {
    loadMyPayments();

    document.getElementById('paymentSearch')
        .addEventListener('input', renderPayments);

    document.getElementById('paymentStatusFilter')
        .addEventListener('change', renderPayments);

    document.getElementById('resetPaymentFilters')
        .addEventListener('click', () => {
            document.getElementById('paymentSearch').value = '';
            document.getElementById('paymentStatusFilter').value = 'ALL';

            renderPayments();
        });

    document.getElementById('logoutBtn')
        .addEventListener('click', logout);
});


let allPayments = [];


async function loadMyPayments() {
    const tableBody = document.getElementById('paymentsTableBody');

    try {
        const response = await fetch('/api/member/payments');

        if (response.status === 401 || response.status === 403) {
            window.location.href = '/auth.html';
            return;
        }

        const data = await response.json();

        if (!response.ok || data.success !== true) {
            throw new Error(data.message || 'Unable to load payment history.');
        }

        if (!Array.isArray(data.payments)) {
            throw new Error('The server returned an unexpected payment format.');
        }

        allPayments = data.payments;

        updateSummary();
        renderPayments();

    } catch (error) {
        console.error('Error loading payments:', error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-message">
                    Unable to load payment history.
                </td>
            </tr>
        `;

        showNotice(error.message || 'Unable to load payment history.');
    }
}


function updateSummary() {
    let totalPayments = 0;
    let successfulAmount = 0;
    let failedCount = 0;

    allPayments.forEach(payment => {
        const amount = Number(payment.Amount_Paid) || 0;

        totalPayments += amount;

        if (payment.Payment_Status === 'SUCCESSFUL') {
            successfulAmount += amount;
        }

        if (payment.Payment_Status === 'FAILED') {
            failedCount++;
        }
    });

    document.getElementById('totalPaymentsAmount').textContent =
        formatCurrency(totalPayments);

    document.getElementById('successfulPaymentsAmount').textContent =
        formatCurrency(successfulAmount);

    document.getElementById('failedPaymentsCount').textContent =
        failedCount;

    document.getElementById('totalPaymentRecords').textContent =
        allPayments.length;
}


function renderPayments() {
    const search = document.getElementById('paymentSearch')
        .value.trim().toLowerCase();

    const selectedStatus =
        document.getElementById('paymentStatusFilter').value;

    let filteredPayments = [...allPayments];

    if (search) {
        filteredPayments = filteredPayments.filter(payment =>
            String(payment.Title || '').toLowerCase().includes(search)
        );
    }

    if (selectedStatus !== 'ALL') {
        filteredPayments = filteredPayments.filter(
            payment => payment.Payment_Status === selectedStatus
        );
    }

    const tableBody = document.getElementById('paymentsTableBody');

    if (filteredPayments.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="6" class="empty-message">
                    No payment records found.
                </td>
            </tr>
        `;

        updateRecordCount(0);
        return;
    }

    tableBody.innerHTML = filteredPayments.map(payment => {
        const paymentId = escapeHTML(payment.Payment_ID);
        const title = escapeHTML(payment.Title || 'Unknown Book');

        const paymentDate = formatDate(payment.Payment_Date);
        const amount = formatCurrency(Number(payment.Amount_Paid) || 0);

        const method = String(payment.Payment_Method || '').toUpperCase();
        const status = String(payment.Payment_Status || '').toUpperCase();

        return `
            <tr>
                <td>#${paymentId}</td>

                <td><strong>${title}</strong></td>

                <td>${paymentDate}</td>

                <td>
                    <span class="amount">${amount}</span>
                </td>

                <td>
                    <span class="method">${escapeHTML(method || '—')}</span>
                </td>

                <td>
                    <span class="status ${getStatusClass(status)}">
                        ${escapeHTML(status || 'UNKNOWN')}
                    </span>
                </td>
            </tr>
        `;
    }).join('');

    updateRecordCount(filteredPayments.length);
}


function getStatusClass(status) {
    if (status === 'SUCCESSFUL') {
        return 'successful';
    }

    if (status === 'FAILED') {
        return 'failed';
    }

    return '';
}


function formatCurrency(amount) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
    }).format(amount);
}


function formatDate(value) {
    if (!value) {
        return '—';
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return '—';
    }

    return date.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric'
    });
}


function updateRecordCount(count) {
    document.getElementById('paymentRecordCount').textContent =
        `${count} payment record${count === 1 ? '' : 's'}`;
}


function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => {
        const entities = {
            '&': '&amp;',
            '<': '&lt;',
            '>': '&gt;',
            '"': '&quot;',
            "'": '&#39;'
        };

        return entities[character];
    });
}


function showNotice(message) {
    const notice = document.getElementById('paymentsNotice');

    notice.textContent = message;
    notice.className = 'notice error';
}


async function logout() {
    try {
        await fetch('/api/auth/logout', {
            method: 'POST'
        });
    } finally {
        window.location.href = '/auth.html';
    }
}