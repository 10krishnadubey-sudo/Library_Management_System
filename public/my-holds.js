document.addEventListener('DOMContentLoaded', () => {
    loadMyHolds();

    document.getElementById('activeSearch')
        .addEventListener('input', renderActiveHolds);

    document.getElementById('activeStatusFilter')
        .addEventListener('change', renderActiveHolds);

    document.getElementById('resetActiveFilters')
        .addEventListener('click', () => {
            document.getElementById('activeSearch').value = '';
            document.getElementById('activeStatusFilter').value = 'ALL';
            renderActiveHolds();
        });

    document.getElementById('historySearch')
        .addEventListener('input', renderHistory);

    document.getElementById('historyStatusFilter')
        .addEventListener('change', renderHistory);

    document.getElementById('resetHistoryFilters')
        .addEventListener('click', () => {
            document.getElementById('historySearch').value = '';
            document.getElementById('historyStatusFilter').value = 'ALL';
            renderHistory();
        });

    document.getElementById('logoutBtn')
        .addEventListener('click', logout);
});


let allHolds = [];


async function loadMyHolds() {
    const activeBody = document.getElementById('activeHoldsBody');
    const historyBody = document.getElementById('historyHoldsBody');

    try {
        const response = await fetch('/api/member/holds');

        if (response.status === 401 || response.status === 403) {
            window.location.href = '/auth.html';
            return;
        }

        const data = await response.json();

        if (!response.ok || data.success !== true) {
            throw new Error(data.message || 'Unable to load reservations.');
        }

        if (!Array.isArray(data.holds)) {
            throw new Error('The server returned an unexpected reservation format.');
        }

        allHolds = data.holds;

        updateSummary();
        renderActiveHolds();
        renderHistory();

    } catch (error) {
        console.error('Error loading reservations:', error);

        activeBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-message">
                    Unable to load current reservations.
                </td>
            </tr>
        `;

        historyBody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-message">
                    Unable to load reservation history.
                </td>
            </tr>
        `;

        showNotice(error.message || 'Unable to load reservations.');
    }
}


function updateSummary() {
    const waiting = allHolds.filter(
        hold => hold.Hold_Status === 'WAITING'
    ).length;

    const ready = allHolds.filter(
        hold => hold.Hold_Status === 'READY'
    ).length;

    const closed = allHolds.filter(
        hold => ['FULFILLED', 'CANCELLED', 'EXPIRED']
            .includes(hold.Hold_Status)
    ).length;

    document.getElementById('totalHoldsCount').textContent =
        allHolds.length;

    document.getElementById('waitingHoldsCount').textContent =
        waiting;

    document.getElementById('readyHoldsCount').textContent =
        ready;

    document.getElementById('closedHoldsCount').textContent =
        closed;
}


function renderActiveHolds() {
    const search = document.getElementById('activeSearch')
        .value.trim().toLowerCase();

    const status = document.getElementById('activeStatusFilter').value;

    let holds = allHolds.filter(hold =>
        ['WAITING', 'READY'].includes(hold.Hold_Status)
    );

    if (search) {
        holds = holds.filter(hold =>
            String(hold.Title || '').toLowerCase().includes(search) ||
            String(hold.Author || '').toLowerCase().includes(search)
        );
    }

    if (status !== 'ALL') {
        holds = holds.filter(hold => hold.Hold_Status === status);
    }

    renderTable(
        'activeHoldsBody',
        holds,
        'No current reservations found.'
    );

    updateRecordCount('activeRecordCount', holds.length);
}


function renderHistory() {
    const search = document.getElementById('historySearch')
        .value.trim().toLowerCase();

    const status = document.getElementById('historyStatusFilter').value;

    let holds = allHolds.filter(hold =>
        ['FULFILLED', 'CANCELLED', 'EXPIRED']
            .includes(hold.Hold_Status)
    );

    if (search) {
        holds = holds.filter(hold =>
            String(hold.Title || '').toLowerCase().includes(search) ||
            String(hold.Author || '').toLowerCase().includes(search)
        );
    }

    if (status !== 'ALL') {
        holds = holds.filter(hold => hold.Hold_Status === status);
    }

    renderTable(
        'historyHoldsBody',
        holds,
        'No reservation history found.'
    );

    updateRecordCount('historyRecordCount', holds.length);
}


function renderTable(elementId, holds, emptyMessage) {
    const tbody = document.getElementById(elementId);

    if (holds.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="5" class="empty-message">
                    ${emptyMessage}
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = holds.map(hold => {
        const title = escapeHTML(hold.Title || 'Unknown Book');
        const author = escapeHTML(hold.Author || 'Unknown Author');

        const requestDate = formatDate(hold.Request_Date);
        const expiryDate = hold.Expiry_Date
            ? formatDate(hold.Expiry_Date)
            : 'Not allocated';

        const status = String(hold.Hold_Status || '').toUpperCase();

        return `
            <tr>
                <td><strong>${title}</strong></td>
                <td>${author}</td>
                <td>${requestDate}</td>
                <td>
                    <span class="status ${getStatusClass(status)}">
                        ${escapeHTML(status)}
                    </span>
                </td>
                <td>${expiryDate}</td>
            </tr>
        `;
    }).join('');
}


function getStatusClass(status) {
    const allowedStatuses = [
        'WAITING',
        'READY',
        'FULFILLED',
        'CANCELLED',
        'EXPIRED'
    ];

    if (!allowedStatuses.includes(status)) {
        return '';
    }

    return status.toLowerCase();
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


function updateRecordCount(elementId, count) {
    document.getElementById(elementId).textContent =
        `${count} reservation${count === 1 ? '' : 's'}`;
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
    const notice = document.getElementById('holdsNotice');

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