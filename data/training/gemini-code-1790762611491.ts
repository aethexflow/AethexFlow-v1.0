export interface MemoryTurn {
  turn_id: number;
  timestamp: string;
  user: string;
  assistant: string;
  tokens: number;
}

export interface SessionState {
  session_id: string;
  buffer_token_count: number;
  working_buffer: MemoryTurn[];
  session_summary?: string;
  last_consolidated_at?: string;
}

export class MemoryEngineTS {
  private state: SessionState;
  private memoryMd: string;
  public dirty: boolean = false;

  private readonly MAX_TOKENS = 3000;
  private readonly MAX_TURNS = 10;

  constructor(state: SessionState, memoryMd: string) {
    this.state = state;
    this.memoryMd = memoryMd;
  }

  public ingestTurn(userText: string, assistantText: string, tokens: number): void {
    if (!this.state.working_buffer) {
      this.state.working_buffer = [];
    }

    const turn: MemoryTurn = {
      turn_id: this.state.working_buffer.length + 1,
      timestamp: new Date().toISOString(),
      user: userText,
      assistant: assistantText,
      tokens: tokens,
    };

    this.state.working_buffer.push(turn);
    this.state.buffer_token_count = (this.state.buffer_token_count || 0) + tokens;
    this.dirty = true;
  }

  public shouldConsolidate(): boolean {
    return (
      this.state.working_buffer.length >= this.MAX_TURNS ||
      this.state.buffer_token_count >= this.MAX_TOKENS
    );
  }

  public consolidate(): { status: string; turnsCleared: number } {
    if (!this.shouldConsolidate()) {
      return { status: "skipped", turnsCleared: 0 };
    }

    const clearedTurns = this.state.working_buffer.length;
    const lastTurnTime = this.state.working_buffer[clearedTurns - 1]?.timestamp;

    // Compact buffer to high-level timeline trace
    const newSummaryEntry = `[\({lastTurnTime}] Compacted\){clearedTurns} turns (${this.state.buffer_token_count} tokens).`;
    this.state.session_summary = this.state.session_summary
      ? `\({this.state.session_summary}\n\){newSummaryEntry}`
      : newSummaryEntry;

    // Reset buffer
    this.state.working_buffer = [];
    this.state.buffer_token_count = 0;
    this.state.last_consolidated_at = new Date().toISOString();
    this.dirty = true;

    return { status: "consolidated", turnsCleared: clearedTurns };
  }

  public getState(): SessionState {
    return this.state;
  }

  public getMemoryMd(): string {
    return this.memoryMd;
  }
}