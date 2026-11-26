document.addEventListener('DOMContentLoaded', () => {
    loadMyFines();

    document.getElementById('fineSearch')
        .addEventListener('input', renderFines);

    document.getElementById('fineStatusFilter')
        .addEventListener('change', renderFines);

    document.getElementById('resetFineFilters')
        .addEventListener('click', () => {
            document.getElementById('fineSearch').value = '';
            document.getElementById('fineStatusFilter').value = 'ALL';

            renderFines();
        });

    document.getElementById('logoutBtn')
        .addEventListener('click', logout);
});


let allFines = [];


async function loadMyFines() {
    const tableBody = document.getElementById('finesTableBody');

    try {
        const response = await fetch('/api/member/fines');

        if (response.status === 401 || response.status === 403) {
            window.location.href = '/auth.html';
            return;
        }

        const data = await response.json();

        if (!response.ok || data.success !== true) {
            throw new Error(data.message || 'Unable to load fine records.');
        }

        if (!Array.isArray(data.fines)) {
            throw new Error('The server returned an unexpected fine-record format.');
        }

        allFines = data.fines;

        updateSummary();
        renderFines();

    } catch (error) {
        console.error('Error loading fines:', error);

        tableBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-message">
                    Unable to load fine records.
                </td>
            </tr>
        `;

        showNotice(error.message || 'Unable to load your fines.');
    }
}


function updateSummary() {
    let total = 0;
    let unpaid = 0;
    let paid = 0;

    allFines.forEach(fine => {
        const amount = Number(fine.Amount) || 0;

        total += amount;

        if (fine.Fine_Status === 'UNPAID') {
            unpaid += amount;
        } else if (fine.Fine_Status === 'PAID') {
            paid += amount;
        }
    });

    document.getElementById('totalCharges').textContent =
        formatCurrency(total);

    document.getElementById('unpaidCharges').textContent =
        formatCurrency(unpaid);

    document.getElementById('paidCharges').textContent =
        formatCurrency(paid);

    document.getElementById('totalFineRecords').textContent =
        allFines.length;
}


function renderFines() {
    const search = document.getElementById('fineSearch')
        .value.trim().toLowerCase();

    const selectedStatus =
        document.getElementById('fineStatusFilter').value;

    let filteredFines = [...allFines];

    if (search) {
        filteredFines = filteredFines.filter(fine =>
            String(fine.Title || '').toLowerCase().includes(search)
        );
    }

    if (selectedStatus !== 'ALL') {
        filteredFines = filteredFines.filter(
            fine => fine.Fine_Status === selectedStatus
        );
    }

    const tableBody = document.getElementById('finesTableBody');

    if (filteredFines.length === 0) {
        tableBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-message">
                    No fine records found.
                </td>
            </tr>
        `;

        updateRecordCount(0);
        return;
    }

    tableBody.innerHTML = filteredFines.map(fine => {
        const title = escapeHTML(fine.Title || 'Unknown Book');
        const chargeType = String(fine.Charge_Type || '').toUpperCase();
        const fineStatus = String(fine.Fine_Status || '').toUpperCase();

        const chargeDate = formatDate(fine.Charge_Date);
        const amount = formatCurrency(Number(fine.Amount) || 0);

        return `
            <tr>
                <td><strong>${title}</strong></td>

                <td>
                    <span class="type">
                        ${escapeHTML(chargeType)}
                    </span>
                </td>

                <td>${chargeDate}</td>

                <td>
                    <span class="amount">${amount}</span>
                </td>

                <td>
                    <span class="status ${getStatusClass(fineStatus)}">
                        ${escapeHTML(fineStatus)}
                    </span>
                </td>
            </tr>
        `;
    }).join('');

    updateRecordCount(filteredFines.length);
}


function getStatusClass(status) {
    if (status === 'PAID') {
        return 'paid';
    }

    if (status === 'UNPAID') {
        return 'unpaid';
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
    document.getElementById('fineRecordCount').textContent =
        `${count} fine record${count === 1 ? '' : 's'}`;
}


function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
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
    const notice = document.getElementById('finesNotice');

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





