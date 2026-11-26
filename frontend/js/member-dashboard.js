document.addEventListener('DOMContentLoaded', () => {
    loadMemberDashboard();

    const logoutBtn = document.getElementById('logoutBtn');

    if (logoutBtn) {
        logoutBtn.addEventListener('click', logoutMember);
    }
});

// Load dashboard data from the backend
async function loadMemberDashboard() {
    try {
        const response = await fetch('/api/member/dashboard', {
            method: 'GET',
            credentials: 'same-origin',
            headers: {
                'Accept': 'application/json'
            }
        });

        console.log('Dashboard API status:', response.status);

        const responseText = await response.text();

        console.log('Dashboard API response:', responseText);

        let result;

        try {
            result = JSON.parse(responseText);
        } catch (error) {
            throw new Error(
                `Server returned invalid JSON. HTTP Status: ${response.status}`
            );
        }

        if (response.status === 401 || response.status === 403) {
            window.location.href = '/auth.html';
            return;
        }

        if (!response.ok || !result.success) {
            showDashboardError(
                result.message || 'Unable to load your dashboard.'
            );
            return;
        }

        displayMemberDashboard(result);

    } catch (error) {
        console.error('Dashboard error:', error);

        showDashboardError(error.message);
    }
}


// Display dashboard information
function displayMemberDashboard(data) {
    const member = data.member;
    const stats = data.stats;

    document.getElementById('welcomeHeading').textContent =
        `Welcome, ${member.name}!`;

    document.getElementById('booksBorrowed').textContent =
        stats.activeLoans;

    document.getElementById('upcomingDue').textContent =
        data.recentLoans.filter(loan => {
            if (loan.Loan_Status !== 'ACTIVE') return false;

            const dueDate = new Date(loan.Due_Date);
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            const nextThreeDays = new Date(today);
            nextThreeDays.setDate(today.getDate() + 3);

            return dueDate >= today && dueDate <= nextThreeDays;
        }).length;

    document.getElementById('activeReservations').textContent =
        stats.activeHolds;

    document.getElementById('outstandingCharges').textContent =
        formatCurrency(stats.totalPayable);

    const activeLoans = data.recentLoans
        .filter(loan => loan.Loan_Status === 'ACTIVE')
        .map(loan => {
            const dueDate = new Date(loan.Due_Date);
            const today = new Date();

            const daysOverdue = Math.max(
                0,
                Math.floor((today - dueDate) / (1000 * 60 * 60 * 24))
            );

            return {
                ...loan,
                daysOverdue
            };
        });

    displayBorrowedBooks(activeLoans);
    displayReservations(data.recentHolds);
}

// Display borrowed books
function displayBorrowedBooks(loans) {
    const tbody = document.getElementById('borrowedBooksBody');

    tbody.replaceChildren();

    if (!loans || loans.length === 0) {
        showEmptyRow(
            tbody,
            4,
            'You do not currently have any borrowed books.'
        );
        return;
    }

    loans.forEach(loan => {
        const row = document.createElement('tr');

        addCell(row, loan.Title);
        addCell(row, formatDate(loan.Issue_Date));
        addCell(row, formatDate(loan.Due_Date));

        const statusCell = document.createElement('td');
        const badge = document.createElement('span');

        badge.className = 'status-badge';

        if (Number(loan.daysOverdue) > 0) {
            badge.textContent = 'Overdue';
            badge.style.color = '#C0392B';
            badge.style.background = '#FCE8E6';
        } else {
            badge.textContent = 'Active';
            badge.style.color = '#218838';
            badge.style.background = '#E8F5E9';
        }

        statusCell.appendChild(badge);
        row.appendChild(statusCell);
        tbody.appendChild(row);
    });
}


// Display reservations
function displayReservations(holds) {
    const tbody = document.getElementById('reservationsBody');

    tbody.replaceChildren();

    if (!holds || holds.length === 0) {
        showEmptyRow(
            tbody,
            4,
            'You do not have any active reservations.'
        );
        return;
    }

    holds.forEach(hold => {
        const row = document.createElement('tr');

        addCell(row, hold.Title);
        addCell(row, formatDate(hold.Request_Date));

        const statusCell = document.createElement('td');
        const badge = document.createElement('span');

        badge.className = 'status-badge';
        badge.textContent = hold.Hold_Status;

        if (hold.Hold_Status === 'READY') {
            badge.style.color = '#218838';
            badge.style.background = '#E8F5E9';
        } else {
            badge.style.color = '#856404';
            badge.style.background = '#FFF3CD';
        }

        statusCell.appendChild(badge);
        row.appendChild(statusCell);

        addCell(row, formatDate(hold.Expiry_Date));

        tbody.appendChild(row);
    });
}


// Safely add a table cell
function addCell(row, value) {
    const cell = document.createElement('td');

    cell.textContent =
        value === null || value === undefined || value === ''
            ? '—'
            : value;

    row.appendChild(cell);
}


// Show an empty table message
function showEmptyRow(tbody, columnCount, message) {
    const row = document.createElement('tr');
    const cell = document.createElement('td');

    cell.colSpan = columnCount;
    cell.className = 'empty-message';
    cell.textContent = message;

    row.appendChild(cell);
    tbody.appendChild(row);
}


// Format database dates
function formatDate(value) {
    if (!value) {
        return '—';
    }

    const parts = String(value).slice(0, 10).split('-');

    if (parts.length !== 3) {
        return value;
    }

    return `${parts[2]}-${parts[1]}-${parts[0]}`;
}


// Format Indian Rupees
function formatCurrency(amount) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2
    }).format(Number(amount) || 0);
}


// Show a clear dashboard error message
function showDashboardError(message) {
    const heading = document.getElementById('welcomeHeading');
    const paragraph = document.querySelector('.welcome-text p');
    const notice = document.getElementById('dashboardNotice');

    if (heading) {
        heading.textContent = 'Unable to load your dashboard';
    }

    if (paragraph) {
        paragraph.textContent =
            'We could not retrieve your library information.';
    }

    if (notice) {
        notice.textContent = message;
        notice.className = 'notice error';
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