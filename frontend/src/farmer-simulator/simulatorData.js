export const farmers = [
  { id: 'F001', name: 'Ramesh', village: 'Rampur' },
  { id: 'F002', name: 'Meena', village: 'Dewas' },
  { id: 'F003', name: 'Suresh', village: 'Sanwer' }
];

export const pendingConfirmations = [
  { id: 'J001', farmerId: 'F001', service: 'Tractor + Rotavator', area: 5 },
  { id: 'J002', farmerId: 'F002', service: 'Seed Drill', area: 3 }
];

export function callbackEvent(farmer) {
  return { type: 'CALLBACK_REQUEST', farmerId: farmer.id,
    message: `${farmer.name} ने वापस कॉल करने का अनुरोध किया।` };
}

export function confirmationEvent(farmerId, jobId) {
  const job = pendingConfirmations.find(item => item.id === jobId && item.farmerId === farmerId);
  if (!job) return null;
  return { type: 'WORK_CONFIRMATION', farmerId, jobId,
    message: `कार्य ${jobId} की पुष्टि प्राप्त हुई।` };
}

export function bookingMessage(farmer, service, date) {
  return { type: 'SMS', farmerId: farmer.id,
    message: `नमस्ते ${farmer.name}, ${date} को ${service} की बुकिंग की सूचना प्राप्त हुई है।` };
}
