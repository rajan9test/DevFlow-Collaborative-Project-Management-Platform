export function getHealth(_req, res) {
  res.status(200).json({
    success: true,
    message: 'DevFlow API is running',
    data: { status: 'healthy', timestamp: new Date().toISOString(), uptime: process.uptime() }
  });
}
