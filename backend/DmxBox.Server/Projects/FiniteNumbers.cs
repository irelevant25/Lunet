using System.Text.Json;
using System.Text.Json.Serialization;

namespace DmxBox.Server.Projects;

/// <summary>
/// Reads a number of a project file only when it is a true number. JSON has no infinity, but "1e999" reads as one:
/// such a value was taken by Import, and the next autosave, which cannot write it, ended the desk program.
/// </summary>
internal sealed class FiniteNumbers : JsonConverter<double>
{
    /// <inheritdoc />
    public override double Read(ref Utf8JsonReader reader, Type typeToConvert, JsonSerializerOptions options)
    {
        double value = reader.GetDouble();
        if (!double.IsFinite(value))
            throw new JsonException("A number in it is too large.");

        return value;
    }

    /// <inheritdoc />
    public override void Write(Utf8JsonWriter writer, double value, JsonSerializerOptions options)
    {
        writer.WriteNumberValue(value);
    }
}
