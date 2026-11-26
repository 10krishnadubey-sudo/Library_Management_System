document.addEventListener('DOMContentLoaded', () => {
    loadMyLoans();

    document.getElementById('logoutBtn')
        ?.addEventListener('click', logoutMember);

    document.getElementById('activeSearch')
        ?.addEventListener('input', renderActiveLoans);

    document.getElementById('activeStatusFilter')
        ?.addEventListener('change', renderActiveLoans);

    document.getElementById('historySearch')
        ?.addEventListener('input', renderLoanHistory);

    document.getElementById('historyStatusFilter')
        ?.addEventListener('change', renderLoanHistory);

    document.getElementById('resetActiveFilters')
        ?.addEventListener('click', () => {
            document.getElementById('activeSearch').value = '';
            document.getElementById('activeStatusFilter').value = 'ALL';
            renderActiveLoans();
        });

    document.getElementById('resetHistoryFilters')
        ?.addEventListener('click', () => {
            document.getElementById('historySearch').value = '';
            document.getElementById('historyStatusFilter').value = 'ALL';
            renderLoanHistory();
        });
});

let allLoans = [];


// Load borrowing records for the logged-in member
async function loadMyLoans() {
    showNotice('');

    try {
        const response = await fetch('/api/member/loans');

        if (response.status === 401 || response.status === 403) {
            window.location.href = '/auth.html';
            return;
        }

        const result = await response.json();

        if (!response.ok || !result.success) {
            throw new Error(
                result.message || 'Unable to load your borrowing records.'
            );
        }

        allLoans = Array.isArray(result.loans) ? result.loans : [];

        updateSummary();
        renderActiveLoans();
        renderLoanHistory();

    } catch (error) {
        console.error('My Loans error:', error);

        showNotice(
            error.message || 'Unable to connect to the server.',
            'error'
        );

        setTableMessage(
            'activeLoansBody',
            5,
            'Unable to load your active loans.'
        );

        setTableMessage(
            'loanHistoryBody',
            5,
            'Unable to load your borrowing history.'
        );

        document.getElementById('activeRecordCount').textContent =
            'Unavailable';

        document.getElementById('historyRecordCount').textContent =
            'Unavailable';
    }
}


// Update summary cards
function updateSummary() {
    const activeLoans = allLoans.filter(
        loan => loan.Loan_Status === 'ACTIVE'
    );

    const historyLoans = allLoans.filter(
        loan => ['RETURNED', 'LOST'].includes(loan.Loan_Status)
    );

    const overdueLoans = activeLoans.filter(
        loan => getOverdueDays(loan.Due_Date) > 0
    );

    const dueSoonLoans = activeLoans.filter(loan => {
        const days = getDaysUntilDue(loan.Due_Date);
        return days >= 0 && days <= 3;
    });

    document.getElementById('activeLoansCount').textContent =
        activeLoans.length;

    document.getElementById('dueSoonCount').textContent =
        dueSoonLoans.length;

    document.getElementById('overdueCount').textContent =
        overdueLoans.length;

    document.getElementById('returnedCount').textContent =
        historyLoans.filter(
            loan => loan.Loan_Status === 'RETURNED'
        ).length;
}


// Render active loans
function renderActiveLoans() {
    const tbody = document.getElementById('activeLoansBody');

    const search = document.getElementById('activeSearch')
        .value.trim().toLowerCase();

    const statusFilter = document.getElementById('activeStatusFilter')
        .value;

    const activeLoans = allLoans.filter(
        loan => loan.Loan_Status === 'ACTIVE'
    );

    const filteredLoans = activeLoans.filter(loan => {
        const title = String(loan.Title || '').toLowerCase();
        const author = String(loan.Author || '').toLowerCase();

        const matchesSearch =
            title.includes(search) || author.includes(search);

        const overdue = getOverdueDays(loan.Due_Date) > 0;

        const matchesStatus =
            statusFilter === 'ALL' ||
            (statusFilter === 'OVERDUE' && overdue) ||
            (statusFilter === 'ACTIVE' && !overdue);

        return matchesSearch && matchesStatus;
    });

    tbody.replaceChildren();

    document.getElementById('activeRecordCount').textContent =
        `${filteredLoans.length} record${filteredLoans.length === 1 ? '' : 's'}`;

    if (filteredLoans.length === 0) {
        setTableMessage(
            'activeLoansBody',
            5,
            activeLoans.length === 0
                ? 'You do not currently have any borrowed books.'
                : 'No loans match your search or selected filter.'
        );
        return;
    }

    filteredLoans.sort((a, b) =>
        String(a.Due_Date || '').localeCompare(String(b.Due_Date || ''))
    );

    filteredLoans.forEach(loan => {
        const row = document.createElement('tr');

        row.appendChild(createBookCell(loan));

        addCell(row, formatDate(loan.Issue_Date), 'date-cell');
        addCell(row, formatDate(loan.Due_Date), 'date-cell');

        const overdueDays = getOverdueDays(loan.Due_Date);
        const chargeCell = document.createElement('td');

        chargeCell.className = overdueDays > 0
            ? 'charge-value charge-overdue'
            : 'charge-value';

        chargeCell.textContent = formatCurrency(overdueDays * 10);
        row.appendChild(chargeCell);

        const statusCell = document.createElement('td');

        statusCell.appendChild(
            createStatusBadge(overdueDays > 0 ? 'OVERDUE' : 'ACTIVE')
        );

        row.appendChild(statusCell);
        tbody.appendChild(row);
    });
}


// Render borrowing history
function renderLoanHistory() {
    const tbody = document.getElementById('loanHistoryBody');

    const search = document.getElementById('historySearch')
        .value.trim().toLowerCase();

    const statusFilter = document.getElementById('historyStatusFilter')
        .value;

    const historyLoans = allLoans.filter(
        loan => ['RETURNED', 'LOST'].includes(loan.Loan_Status)
    );

    const filteredLoans = historyLoans.filter(loan => {
        const title = String(loan.Title || '').toLowerCase();
        const author = String(loan.Author || '').toLowerCase();

        const matchesSearch =
            title.includes(search) || author.includes(search);

        const matchesStatus =
            statusFilter === 'ALL' ||
            loan.Loan_Status === statusFilter;

        return matchesSearch && matchesStatus;
    });

    tbody.replaceChildren();

    document.getElementById('historyRecordCount').textContent =
        `${filteredLoans.length} record${filteredLoans.length === 1 ? '' : 's'}`;

    if (filteredLoans.length === 0) {
        setTableMessage(
            'loanHistoryBody',
            5,
            historyLoans.length === 0
                ? 'You do not have any previous borrowing records.'
                : 'No history records match your search or filter.'
        );
        return;
    }

    filteredLoans.sort((a, b) =>
        String(b.Issue_Date || '').localeCompare(String(a.Issue_Date || ''))
    );

    filteredLoans.forEach(loan => {
        const row = document.createElement('tr');

        row.appendChild(createBookCell(loan));

        addCell(row, formatDate(loan.Issue_Date), 'date-cell');
        addCell(row, formatDate(loan.Due_Date), 'date-cell');
        addCell(row, formatDate(loan.Return_Date), 'date-cell');

        const statusCell = document.createElement('td');
        statusCell.appendChild(createStatusBadge(loan.Loan_Status));

        row.appendChild(statusCell);
        tbody.appendChild(row);
    });
}


// Create book details safely
function createBookCell(loan) {
    const cell = document.createElement('td');

    const title = document.createElement('div');
    title.className = 'book-title';
    title.textContent = loan.Title || 'Unknown title';

    const author = document.createElement('div');
    author.className = 'book-author';
    author.textContent = loan.Author
        ? `By ${loan.Author}`
        : 'Author unavailable';

    cell.append(title, author);

    return cell;
}


// Create status badges
function createStatusBadge(status) {
    const badge = document.createElement('span');

    badge.className = 'status-badge';

    const labels = {
        ACTIVE: 'Active',
        OVERDUE: 'Overdue',
        RETURNED: 'Returned',
        LOST: 'Lost'
    };

    const classes = {
        ACTIVE: 'status-active',
        OVERDUE: 'status-overdue',
        RETURNED: 'status-returned',
        LOST: 'status-lost'
    };

    badge.textContent = labels[status] || status || 'Unknown';
    badge.classList.add(classes[status] || 'status-returned');

    return badge;
}


// Add table cells safely
function addCell(row, value, className = '') {
    const cell = document.createElement('td');

    if (className) {
        cell.className = className;
    }

    cell.textContent =
        value === null || value === undefined || value === ''
            ? '—'
            : value;

    row.appendChild(cell);
}


// Show empty table messages
function setTableMessage(tbodyId, columnCount, message) {
    const tbody = document.getElementById(tbodyId);

    if (!tbody) {
        return;
    }

    tbody.replaceChildren();

    const row = document.createElement('tr');
    const cell = document.createElement('td');

    cell.colSpan = columnCount;
    cell.className = 'empty-message';
    cell.textContent = message;

    row.appendChild(cell);
    tbody.appendChild(row);
}


// Calculate overdue calendar days
function getOverdueDays(dueDate) {
    if (!dueDate) {
        return 0;
    }

    const due = parseDatabaseDate(dueDate);

    if (!due) {
        return 0;
    }

    const today = new Date();

    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);

    return Math.max(
        0,
        Math.floor((today.getTime() - due.getTime()) / 86400000)
    );
}


// Calculate days until due
function getDaysUntilDue(dueDate) {
    if (!dueDate) {
        return Number.NaN;
    }

    const due = parseDatabaseDate(dueDate);

    if (!due) {
        return Number.NaN;
    }

    const today = new Date();

    today.setHours(0, 0, 0, 0);
    due.setHours(0, 0, 0, 0);

    return Math.round(
        (due.getTime() - today.getTime()) / 86400000
    );
}


// Parse a MySQL DATE without timezone shifting
function parseDatabaseDate(value) {
    if (!value) {
        return null;
    }

    const parts = String(value).slice(0, 10).split('-');

    if (parts.length !== 3) {
        return null;
    }

    const year = Number(parts[0]);
    const month = Number(parts[1]);
    const day = Number(parts[2]);

    if (
        !year ||
        month < 1 ||
        month > 12 ||
        day < 1 ||
        day > 31
    ) {
        return null;
    }

    const date = new Date(year, month - 1, day);

    if (
        date.getFullYear() !== year ||
        date.getMonth() !== month - 1 ||
        date.getDate() !== day
    ) {
        return null;
    }

    return date;
}


// Format dates
function formatDate(value) {
    const date = parseDatabaseDate(value);

    if (!date) {
        return '—';
    }

    return date.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
    });
}


// Format Indian Rupees
function formatCurrency(amount) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2
    }).format(Number(amount) || 0);
}


// Display notification
function showNotice(message, type = '') {
    const notice = document.getElementById('loansNotice');

    if (!notice) {
        return;
    }

    notice.textContent = message;
    notice.className = 'notice';

    if (message && type) {
        notice.classList.add(type);
    }
}


// Log out the member
async function logoutMember() {
    if (!window.confirm('Are you sure you want to log out?')) {
        return;
    }

    const button = document.getElementById('logoutBtn');

    button.disabled = true;
    button.textContent = 'Logging out...';

    try {
        const response = await fetch('/api/auth/logout', {
            method: 'POST'
        });

        const result = await response.json();

        if (response.ok && result.success) {
            window.location.href = '/auth.html';
            return;
        }

        alert(result.message || 'Unable to log out.');

    } catch (error) {
        console.error('Logout error:', error);
        alert('Unable to connect to the server. Please try again.');
    }

    button.disabled = false;
    button.textContent = 'Logout';
}