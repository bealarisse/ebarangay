// Safe resident defaults. Official values are fetched from the admin payment configuration API.
export const DEMO_PAYMENT_DETAILS = {
  GCash: {
    accountNumber: '123456789',
    accountName: 'Juan Dela Cruz',
    instructions: 'Verify the account details before paying. This test number is not a real GCash account.',
  },
  Maya: {
    accountNumber: '987654321',
    accountName: 'Juan Dela Cruz',
    instructions: 'Use test details only. Enter your payment reference and upload proof for admin verification.',
  },
};

export const DEMO_PAYMENT_LABEL = 'TEST / DEMO ONLY - these details cannot receive real payments';
