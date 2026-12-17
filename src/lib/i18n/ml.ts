export const ML = {
  appTitle: 'കള്ളനും പോലീസും',
  appSubtitle: 'THE NOSTALGIA PARTY GAME',
  lobby: {
    createRoom: 'Create New Room',
    joinRoom: 'Join Room',
    roomCode: 'Room Code',
    playerName: 'Your Name',
    startConfirm: 'START (Ready)',
    cancelReady: 'NOT READY (Cancel)',
    countdownStarting: 'Game starting in...',
    countdownLocked: 'Room Locked — Launching Game!',
    waitingForPlayers: 'Waiting for all players to press START',
  },
  // Inside active gameplay: Malayalam only
  turn: {
    fold: 'മടക്കുക (Fold)',
    shake: 'കുലുക്കുക (Shake)',
    drop: 'ഇടുക (Drop)',
    pickPaper: 'ഒരു പേപ്പർ എടുക്കുക',
    revealRole: 'കഥാപാത്രം വെളിപ്പെടുത്തുക',
    policeGuessPrompt: 'കള്ളൻ ആരാണെന്ന് തിരഞ്ഞെടുക്കുക',
    confirmGuess: 'ഉറപ്പിക്കുക',
  },
  ledger: {
    title: 'കണക്ക് പുസ്തകം',
    roundLedger: 'റൗണ്ട് കണക്ക്',
    overallLedger: 'മൊത്തം സ്കോർ',
    nextRound: 'അടുത്ത റൗണ്ട്',
    gameCompleted: 'കളി പൂർത്തിയായി',
  },
  comms: {
    videoVoiceMode: 'Video + Voice (1–10 Players)',
    voiceOnlyMode: 'Voice Only (11–15 Players)',
    switchedToVoiceOnly: '11th player joined — Room switched to Voice Only mode.',
  },
} as const;
