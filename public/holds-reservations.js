// ReadWell - Holds & Reservations

const memberSelect = document.getElementById('memberSelect');
const bookSelect = document.getElementById('bookSelect');
const holdForm = document.getElementById('holdForm');
const holdMessage = document.getElementById('holdMessage');
const holdsTableBody = document.getElementById('holdsTableBody');
const refreshHoldsButton = document.getElementById('refreshHolds');
const tableMessage = document.getElementById('tableMessage');


// Display messages
function showMessage(element, message, isError = false) {
    element.textContent = message;
    element.style.color = isError ? '#C0392B' : '#246451';
}


// Format database dates without shifting the day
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
    ).toLocaleString('en-IN', { month: 'short' });

    return `${day} ${monthName} ${year}`;
}


// Load approved members
async function loadMembers() {
    try {
        const response = await fetch('/api/librarian/hold-members');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to load members.');
        }

        memberSelect.innerHTML =
            '<option value="">Select a member</option>';

        data.members.forEach(member => {
            const option = document.createElement('option');

            option.value = member.Member_ID;
            option.textContent =
                `${member.Member_Name} (ID: ${member.Member_ID})`;

            memberSelect.appendChild(option);
        });

    } catch (error) {
        showMessage(holdMessage, error.message, true);
    }
}


// Load books that have no available copies
async function loadUnavailableBooks() {
    try {
        const response = await fetch('/api/librarian/hold-books');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to load books.');
        }

        bookSelect.innerHTML =
            '<option value="">Select a book</option>';

        if (data.books.length === 0) {
            bookSelect.innerHTML =
                '<option value="">No unavailable books</option>';
            bookSelect.disabled = true;
            return;
        }

        bookSelect.disabled = false;

        data.books.forEach(book => {
            const option = document.createElement('option');

            option.value = book.Book_ID;
            option.textContent =
                `${book.Title} — ${book.Author}`;

            bookSelect.appendChild(option);
        });

    } catch (error) {
        showMessage(holdMessage, error.message, true);
    }
}


// Load all hold records
async function loadHolds() {
    try {
        const response = await fetch('/api/librarian/holds');
        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to load holds.');
        }

        holdsTableBody.innerHTML = '';

        if (data.holds.length === 0) {
            holdsTableBody.innerHTML = `
                <tr>
                    <td colspan="8">No hold records found.</td>
                </tr>
            `;
            return;
        }

        data.holds.forEach(hold => {
            const row = document.createElement('tr');

            const values = [
                hold.Hold_ID,
                hold.Member_Name,
                hold.Title,
                formatDate(hold.Request_Date),
                hold.Hold_Status,
                hold.Accession_Number || '-',
                formatDate(hold.Expiry_Date)
            ];

            values.forEach((value, index) => {
                const cell = document.createElement('td');

                if (index === 4) {
                    const badge = document.createElement('span');
                    badge.className =
                        `status-badge status-${String(value).toLowerCase()}`;
                    badge.textContent = value;
                    cell.appendChild(badge);
                } else {
                    cell.textContent = value ?? '-';
                }

                row.appendChild(cell);
            });
            

         // Action column
const actionCell = document.createElement('td');

if (hold.Hold_Status === 'READY') {
    const collectButton = document.createElement('button');

    collectButton.type = 'button';
    collectButton.textContent = 'Confirm Collection';
    collectButton.className = 'primary-button';

    collectButton.addEventListener('click', async () => {
        const confirmed = confirm(
            `Confirm that ${hold.Member_Name} has collected "${hold.Title}"?`
        );

        if (!confirmed) {
            return;
        }

        collectButton.disabled = true;
        collectButton.textContent = 'Processing...';

        try {
            const response = await fetch(
                `/api/librarian/holds/${hold.Hold_ID}/collect`,
                { method: 'POST' }
            );

            const result = await response.json();

            if (!response.ok || !result.success) {
                throw new Error(
                    result.message || 'Unable to confirm collection.'
                );
            }

            showMessage(tableMessage, result.message);

            await Promise.all([
                loadHolds(),
                loadUnavailableBooks()
            ]);

        } catch (error) {
            showMessage(tableMessage, error.message, true);

            collectButton.disabled = false;
            collectButton.textContent = 'Confirm Collection';
        }
    });

    actionCell.appendChild(collectButton);
} else {
    actionCell.textContent = '-';
}

row.appendChild(actionCell);


            holdsTableBody.appendChild(row);
        });

    } catch (error) {
        holdsTableBody.innerHTML = `
            <tr>
                <td colspan="8">Unable to load hold records.</td>
            </tr>
        `;

        showMessage(tableMessage, error.message, true);
    }
}


// Create a hold
holdForm.addEventListener('submit', async function (event) {
    event.preventDefault();

    const memberId = memberSelect.value;
    const bookId = bookSelect.value;

    if (!memberId || !bookId) {
        showMessage(
            holdMessage,
            'Please select both a member and a book.',
            true
        );
        return;
    }

    const submitButton = holdForm.querySelector(
        'button[type="submit"]'
    );

    submitButton.disabled = true;

    showMessage(holdMessage, 'Creating hold...');

    try {
        const response = await fetch('/api/librarian/holds', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                memberId: Number(memberId),
                bookId: Number(bookId)
            })
        });

        const data = await response.json();

        if (!response.ok || !data.success) {
            throw new Error(data.message || 'Unable to create hold.');
        }

        showMessage(holdMessage, data.message);

        holdForm.reset();

        await Promise.all([
            loadUnavailableBooks(),
            loadHolds()
        ]);

    } catch (error) {
        showMessage(holdMessage, error.message, true);
    } finally {
        submitButton.disabled = false;
    }
});


// Refresh records
refreshHoldsButton.addEventListener('click', async function () {
    await Promise.all([
        loadMembers(),
        loadUnavailableBooks(),
        loadHolds()
    ]);
});


// Initial page load
loadMembers();
loadUnavailableBooks();
loadHolds();
