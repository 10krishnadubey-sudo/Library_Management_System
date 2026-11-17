// ReadWell - Fines & Charges Management

const finesTableBody = document.getElementById('finesTableBody');
const tableMessage = document.getElementById('tableMessage');
const refreshFinesButton = document.getElementById('refreshFines');

const unpaidTotal = document.getElementById('unpaidTotal');
const paidTotal = document.getElementById('paidTotal');
const fineCount = document.getElementById('fineCount');

const searchInput = document.getElementById('searchInput');
const statusFilter = document.getElementById('statusFilter');
const typeFilter = document.getElementById('typeFilter');

let allFines = [];


// Display messages
function showTableMessage(message, isError = false) {
    tableMessage.textContent = message;
    tableMessage.className = isError
        ? 'message error'
        : 'message';
}


// Format Indian currency
function formatCurrency(amount) {
    return Number(amount).toLocaleString('en-IN', {
        style: 'currency',
        currency: 'INR',
        minimumFractionDigits: 2
    });
}


// Format dates without timezone shifting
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

    return `${day} ${new Date(
        Number(year),
        Number(month) - 1,
        1
    ).toLocaleString('en-IN', {
        month: 'short'
    })} ${year}`;
}


// Load fines from the server
async function loadFines() {
    refreshFinesButton.disabled = true;
    showTableMessage('Loading fine records...');

    try {
        const response = await fetch('/api/librarian/fines');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(
                data.message || 'Unable to load fine records.'
            );
        }

        allFines = data.fines;

        updateSummary();
        renderFines();

    } catch (error) {
        allFines = [];

        updateSummary();
        finesTableBody.innerHTML = '';

        showTableMessage(
            error.message || 'Unable to load fine records.',
            true
        );

        console.error('Load fines error:', error);

    } finally {
        refreshFinesButton.disabled = false;
    }
}


// Calculate summary totals
function updateSummary() {
    let unpaid = 0;
    let paid = 0;

    allFines.forEach(fine => {
        const amount = Number(fine.Amount);

        if (fine.Fine_Status === 'UNPAID') {
            unpaid += amount;
        } else if (fine.Fine_Status === 'PAID') {
            paid += amount;
        }
    });

    unpaidTotal.textContent = formatCurrency(unpaid);
    paidTotal.textContent = formatCurrency(paid);
    fineCount.textContent = allFines.length;
}


// Display filtered fine records
function renderFines() {
    const searchTerm = searchInput.value.trim().toLowerCase();
    const selectedStatus = statusFilter.value;
    const selectedType = typeFilter.value;

    // Search only by Fine ID, Member Name, or Book Title
    const filteredFines = allFines.filter(fine => {

        const matchesSearch =
            String(fine.Fine_ID)
                .includes(searchTerm) ||

            String(fine.Member_Name || '')
                .toLowerCase()
                .includes(searchTerm) ||

            String(fine.Title || '')
                .toLowerCase()
                .includes(searchTerm);

        const matchesStatus =
            selectedStatus === 'ALL' ||
            fine.Fine_Status === selectedStatus;

        const matchesType =
            selectedType === 'ALL' ||
            fine.Charge_Type === selectedType;

        return matchesSearch && matchesStatus && matchesType;
    });

    // Clear previous table rows
    finesTableBody.innerHTML = '';

    // Handle empty search results
    if (filteredFines.length === 0) {
        showTableMessage(
            allFines.length === 0
                ? 'No fine records found.'
                : 'No fine records match your search or filters.'
        );
        return;
    }

    // Display record count
    showTableMessage(
        `Showing ${filteredFines.length} of ${allFines.length} fine records.`
    );

    // Display each fine record
    filteredFines.forEach(fine => {
        const row = document.createElement('tr');

        const values = [
            fine.Fine_ID,
            `${fine.Member_Name} (ID: ${fine.Member_ID})`,
            fine.Title,
            fine.Accession_Number,
            fine.Charge_Type,
            formatCurrency(fine.Amount),
            formatDate(fine.Charge_Date)
        ];

        values.forEach(value => {
            const cell = document.createElement('td');

            cell.textContent = value ?? '-';

            if (
                fine.Charge_Type === 'REPLACEMENT' &&
                value === 'REPLACEMENT'
            ) {
                cell.className = 'charge-type';
            }

            row.appendChild(cell);
        });

        // Create status badge
        const statusCell = document.createElement('td');
        const statusBadge = document.createElement('span');

        statusBadge.className =
            `status ${String(fine.Fine_Status).toLowerCase()}`;

        statusBadge.textContent = fine.Fine_Status;

        statusCell.appendChild(statusBadge);
        row.appendChild(statusCell);

        finesTableBody.appendChild(row);
    });
}


// Search and filter events
searchInput.addEventListener('input', renderFines);
statusFilter.addEventListener('change', renderFines);
typeFilter.addEventListener('change', renderFines);


// Refresh fine records
refreshFinesButton.addEventListener('click', loadFines);


// Load records when the page opens
loadFines();