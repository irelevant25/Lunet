namespace DmxBox.Server.Core;

// The parts the stack is played with: a fader it holds, a move of one, a crossfade, and a step in the stack.
internal partial class Desk
{
    // A fader on the desk: of a channel, of a memory, of an effect ("Effect"; see Desk.Effects.cs) or
    // of a sound ("Sound"; see Desk.Sounds.cs).
    private readonly record struct Fader(bool Memory, int Number, bool Effect = false, bool Sound = false)
    {
        // True for the fader of a channel.
        public bool Channel => !Memory && !Effect && !Sound;
    }

    // A fader on its way: from one level to another, over some seconds.
    // A fader the stack moves: from when, how long, from and to; "Final" where it stands at the end when that is not
    // "To" (a pan or tilt of a head with a home of its own goes to its home on the way to 0, which means home).
    private readonly record struct FaderMove(double Start, double Seconds, int From, int To, int? Final = null)
    {
        public int Target => Final ?? To;
    }

    // A crossfade of the stack, see _crossfade: the faders that take part, each with the level it
    // starts from and the level it goes to, the light they give at the start and at the end, how
    // long each channel takes on its way, and how long the fade has run at the last move of the faders.
    private sealed class Crossfade(double start, int channels)
    {
        public Dictionary<Fader, (byte From, byte To)> Faders { get; } = [];

        // Those of them that come up sooner than a channel they light gets where it goes (a cue on top of a longer
        // fade): they count on their own too, highest wins.
        public HashSet<Fader> OnTheirOwn { get; } = [];

        public byte[] From { get; } = new byte[channels];

        public byte[] To { get; } = new byte[channels];

        // Seconds each channel takes: one that rises that of the fader that brings it highest, one that falls that of
        // the fader that held it up highest (TimeCrossfade).
        public double[] Seconds { get; } = new double[channels];

        public double Start { get; set; } = start;

        public double Elapsed { get; set; }

        // True once every channel has arrived.
        public bool Over => Seconds.All(seconds => Elapsed >= seconds);

        // A channel goes from its level at the start to the one at the end at one pace, in its own time.
        public byte ValueAt(int channel)
        {
            double done = Seconds[channel] <= 0 ? 1 : Math.Clamp(Elapsed / Seconds[channel], 0, 1);
            return (byte)Math.Round(From[channel] + ((To[channel] - From[channel]) * done));
        }
    }

    // What a fader is to have while certain steps are on: its level, and the step it has that from.
    private readonly record struct Holder(StackEntry Entry, int Level, bool Jump);

    // A step of the stack with its name and its number.
    private sealed class StackEntry(int id, CueNumber cue, Step step)
    {
        public int Id { get; } = id;

        public CueNumber Cue { get; set; } = cue;

        public Step Step { get; set; } = step;

        public StackStep ForUi()
        {
            return new StackStep(Id, Cue.ToString(), Step.Target, Step.Number, Step.Value, Step.Up, Step.Wait, Step.Down)
            {
                Color = Step.Color,
                Add = Step.Add,
                Continue = Step.Continue,
                Disabled = Step.Disabled,
                Muted = Step.Muted,
                At = Step.At,
                Move = Step.Move,
                Text = Step.Text,
                With = Step.With,
            };
        }
    }
}
