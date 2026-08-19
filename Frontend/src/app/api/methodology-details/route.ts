import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');

    if (!code) {
      return NextResponse.json(
        { error: 'Methodology code is required' },
        { status: 400 }
      );
    }

    // For now, we'll use static data based on the YAML files
    // In a real implementation, you would fetch this from your backend service
    const methodologyData: { [key: string]: any } = {
      'C03000000': {
        version: '2.1',
        releaseDate: '2024-01-15',
        standard: 'PURO',
        category: 'DACCS',
        description: 'This methodology provides procedures for quantifying CO2 removal through direct air capture and permanent geological storage.'
      },
      'ISO000000': {
        version: '2024',
        releaseDate: '2024-01-15',
        standard: 'Isometric',
        category: 'Mineralization',
        description: 'This methodology provides procedures for quantifying CO2 removal through direct air capture or biogenic sources with permanent in-situ mineralization storage. Covers both DAC and biogenic methods with geological storage via mineralization.'
      }
    };

    const details = methodologyData[code];

    if (!details) {
      return NextResponse.json(
        { error: 'Methodology not found' },
        { status: 404 }
      );
    }

    return NextResponse.json(details);
  } catch (error) {
    console.error('Error fetching methodology details:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
